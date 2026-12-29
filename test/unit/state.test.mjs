import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  INITIAL_STATE,
  MAX_BACKOFF_MS,
  MAX_WAIT_MS,
  MIN_GAP_MS,
  POLL_MS,
  QUICK_RETRY_MS,
  backoffMs,
  gapMs,
  isDue,
  isGrace,
  reduce,
} from '../../extension/lib/state.js';

const T = 1_800_000_000_000;
const ok = (count, at = T) => reduce(INITIAL_STATE, { kind: 'count', count, atLeast: false, via: 'inbox' }, at, at + 400);

test('a count resets failures and schedules the next poll one minute after the request started', () => {
  const failed = reduce(ok(3), { kind: 'offline' }, T + 60_000, T + 60_100);
  const next = reduce(failed, { kind: 'count', count: 5, atLeast: false, via: 'inbox' }, T + 90_000, T + 90_700);
  assert.equal(next.status, 'ok');
  assert.equal(next.count, 5);
  assert.equal(next.failures, 0);
  assert.equal(next.countAt, T + 90_700);
  assert.equal(next.nextCheckAt, T + 90_000 + POLL_MS);
});

test('the poll interval GitHub asks for is obeyed, never below one minute, never above one hour', () => {
  const at = (pollMs) => reduce(INITIAL_STATE, { kind: 'count', count: 1, atLeast: false, via: 'api', pollMs }, T, T).nextCheckAt - T;
  assert.equal(at(120_000), 120_000);
  assert.equal(at(5_000), POLL_MS);
  assert.equal(at(null), POLL_MS);
  assert.equal(at(24 * 3_600_000), MAX_WAIT_MS);
});

test('signed out forgets the count and keeps polling every minute', () => {
  const next = reduce(ok(9), { kind: 'signedOut' }, T + 60_000, T + 60_200);
  assert.deepEqual([next.status, next.count, next.failures, next.nextCheckAt], ['signedOut', null, 0, T + 120_000]);
});

test('offline keeps the last count, retries after 30 seconds once, then every minute', () => {
  const first = reduce(ok(9), { kind: 'offline' }, T + 60_000, T + 60_000);
  assert.deepEqual([first.status, first.count, first.failures], ['offline', 9, 1]);
  assert.equal(first.nextCheckAt - (T + 60_000), QUICK_RETRY_MS);
  const second = reduce(first, { kind: 'offline' }, T + 90_000, T + 90_000);
  assert.equal(second.failures, 2);
  assert.equal(second.nextCheckAt - (T + 90_000), POLL_MS);
  const tenth = Array.from({ length: 8 }).reduce((state) => reduce(state, { kind: 'offline' }, T, T), second);
  assert.equal(tenth.nextCheckAt - T, POLL_MS);
});

test('server errors back off: 30s, 1, 2, 4 ... capped at 30 minutes', () => {
  let state = ok(9);
  const waits = [];
  for (let attempt = 0; attempt < 9; attempt += 1) {
    state = reduce(state, { kind: 'error', httpStatus: 503 }, T, T);
    waits.push((state.nextCheckAt - T) / 1000);
  }
  assert.deepEqual(waits, [30, 60, 120, 240, 480, 960, 1800, 1800, 1800]);
  assert.equal(state.httpStatus, 503);
  assert.equal(state.count, 9);
});

test('rate limit waits as long as GitHub says, at least a minute, at most an hour', () => {
  const wait = (retryAfterMs) => reduce(ok(9), { kind: 'rateLimited', retryAfterMs }, T, T).nextCheckAt - T;
  assert.equal(wait(600_000), 600_000);
  assert.equal(wait(1_000), POLL_MS);
  assert.equal(wait(10 * 3_600_000), MAX_WAIT_MS);
  assert.equal(wait(null), POLL_MS);
  const twice = reduce(reduce(ok(9), { kind: 'rateLimited', retryAfterMs: null }, T, T), { kind: 'rateLimited', retryAfterMs: null }, T, T);
  assert.equal(twice.nextCheckAt - T, 2 * POLL_MS);
});

test('unreadable drops the count and backs off', () => {
  const first = reduce(ok(9), { kind: 'unreadable', reason: 'no-inbox-link' }, T, T);
  assert.deepEqual([first.status, first.count, first.reason, first.nextCheckAt - T], ['unreadable', null, 'no-inbox-link', POLL_MS]);
  const fifth = [2, 3, 4, 5].reduce((state) => reduce(state, { kind: 'unreadable' }, T, T), first);
  assert.equal(fifth.nextCheckAt - T, 16 * POLL_MS);
  assert.equal(backoffMs(50), MAX_BACKOFF_MS);
});

test('a refused token drops the count and keeps the HTTP status', () => {
  const next = reduce(ok(9), { kind: 'tokenInvalid', httpStatus: 401 }, T, T);
  assert.deepEqual([next.status, next.count, next.httpStatus], ['tokenInvalid', null, 401]);
});

test('an unknown result kind is treated as unreadable', () => {
  assert.equal(reduce(ok(9), { kind: 'surprise' }, T, T).status, 'unreadable');
});

test('timer checks run only when due', () => {
  const state = ok(9);
  assert.equal(isDue(state, T + 30_000, false), false);
  assert.equal(isDue(state, T + POLL_MS - 1_000, false), true);
  assert.equal(isDue(state, T + POLL_MS, false), true);
  assert.equal(isDue(INITIAL_STATE, T, false), true);
});

test('user-triggered checks run at once, except while rate limited', () => {
  assert.equal(isDue(ok(9), T + 5_000, true), true);
  const unreadable = reduce(ok(9), { kind: 'unreadable' }, T, T);
  assert.equal(isDue(unreadable, T + 5_000, true), true);
  const limited = reduce(ok(9), { kind: 'rateLimited', retryAfterMs: 600_000 }, T, T);
  assert.equal(isDue(limited, T + 5_000, true), false);
  assert.equal(isDue(limited, T + 600_000, true), true);
});

test('a next check far in the future (clock moved back) does not stall polling', () => {
  const state = { ...ok(9), nextCheckAt: T + 5 * 3_600_000 };
  assert.equal(isDue(state, T, false), true);
});

test('checks closer than two seconds are delayed, not dropped', () => {
  const state = ok(9);
  assert.equal(gapMs(state, state.checkedAt + 500), MIN_GAP_MS - 500);
  assert.equal(gapMs(state, state.checkedAt + MIN_GAP_MS + 1), 0);
  assert.equal(gapMs(state, state.checkedAt - 60_000), MIN_GAP_MS);
});

test('one failure keeps a fresh count on screen, an old count is not kept', () => {
  const first = reduce(ok(9), { kind: 'offline' }, T + 60_000, T + 60_000);
  assert.equal(isGrace(first, T + 61_000), true);
  assert.equal(isGrace(first, T + 10 * POLL_MS), false);
  const second = reduce(first, { kind: 'offline' }, T + 90_000, T + 90_000);
  assert.equal(isGrace(second, T + 91_000), false);
  const neverCounted = reduce(INITIAL_STATE, { kind: 'offline' }, T, T);
  assert.equal(isGrace(neverCounted, T + 1), false);
  const limited = reduce(ok(9), { kind: 'rateLimited', retryAfterMs: null }, T, T);
  assert.equal(isGrace(limited, T + 1), false);
});
