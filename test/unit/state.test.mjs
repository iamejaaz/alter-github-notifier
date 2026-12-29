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
const ok = (count, at = T) => reduce(INITIAL_STATE, { kind: 'count', count, atLeast: false }, at, at + 400);

test('a count resets failures and schedules the next poll one minute after the request started', () => {
  const failed = reduce(ok(3), { kind: 'offline' }, T + 60_000, T + 60_100);
  const next = reduce(failed, { kind: 'count', count: 5, atLeast: false }, T + 90_000, T + 90_700);
  assert.equal(next.status, 'ok');
  assert.equal(next.count, 5);
  assert.equal(next.failures, 0);
  assert.equal(next.countAt, T + 90_700);
  assert.equal(next.nextCheckAt, T + 90_000 + POLL_MS);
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

test('server errors back off: 30s, 1, 2, 4 minutes, capped at 5 minutes', () => {
  let state = ok(9);
  const waits = [];
  for (let attempt = 0; attempt < 9; attempt += 1) {
    state = reduce(state, { kind: 'error', httpStatus: 503 }, T, T);
    waits.push((state.nextCheckAt - T) / 1000);
  }
  assert.deepEqual(waits, [30, 60, 120, 240, 300, 300, 300, 300, 300]);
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
  assert.equal(backoffMs(3), 4 * POLL_MS);
  assert.equal(fifth.nextCheckAt - T, MAX_BACKOFF_MS);
  assert.equal(MAX_BACKOFF_MS, 5 * POLL_MS);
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
  assert.equal(isDue(reduce(ok(9), { kind: 'offline' }, T, T), T + 5_000, true), true);
  assert.equal(isDue(reduce(ok(9), { kind: 'signedOut' }, T, T), T + 5_000, true), true);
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

test('while GitHub fails or its page is unreadable, user-triggered checks run at most every 30 seconds', () => {
  for (const kind of ['error', 'unreadable']) {
    const failing = reduce(reduce(ok(9), { kind }, T, T), { kind }, T + 60_000, T + 60_000);
    assert.equal(isDue(failing, T + 65_000, true), false, kind);
    assert.equal(isDue(failing, T + 60_000 + QUICK_RETRY_MS, true), true, kind);
  }
});

test('a user-triggered retry while failing never moves the next automatic check later', () => {
  let state = reduce(ok(9), { kind: 'error', httpStatus: 503 }, T, T);
  assert.deepEqual([state.failures, state.nextCheckAt - T], [1, QUICK_RETRY_MS]);
  for (let second = 1; second <= 20; second += 1) {
    state = reduce(state, { kind: 'error', httpStatus: 503 }, T + second * 1_000, T + second * 1_000, true);
  }
  assert.deepEqual([state.failures, state.nextCheckAt - T], [2, QUICK_RETRY_MS]);
  state = reduce(state, { kind: 'error', httpStatus: 503 }, T + 31_000, T + 31_000, true);
  assert.deepEqual([state.failures, state.nextCheckAt - (T + 31_000)], [2, POLL_MS]);
  state = reduce(state, { kind: 'error', httpStatus: 503 }, T + 91_000, T + 91_000);
  assert.deepEqual([state.failures, state.nextCheckAt - (T + 91_000)], [3, 2 * POLL_MS]);
});

test('a first user-triggered failure counts like any other', () => {
  const state = reduce(ok(9), { kind: 'offline' }, T + 5_000, T + 5_000, true);
  assert.deepEqual([state.failures, state.nextCheckAt - (T + 5_000)], [1, QUICK_RETRY_MS]);
});

test('a user-triggered rate limit answer is obeyed in full', () => {
  const failing = reduce(ok(9), { kind: 'offline' }, T, T);
  const limited = reduce(failing, { kind: 'rateLimited', retryAfterMs: 600_000 }, T + 1_000, T + 1_000, true);
  assert.equal(limited.nextCheckAt - (T + 1_000), 600_000);
});

test('site access turned off forgets the count and looks again every minute', () => {
  const next = reduce(ok(9), { kind: 'noAccess' }, T + 60_000, T + 60_010);
  assert.deepEqual([next.status, next.count, next.failures, next.nextCheckAt], ['noAccess', null, 0, T + 120_000]);
});

test('after a stretch with no connection, another kind of failure counts as the second one', () => {
  const offline = Array.from({ length: 10 }).reduce((state) => reduce(state, { kind: 'offline' }, T, T), ok(9));
  assert.equal(offline.failures, 10);
  const error = reduce(offline, { kind: 'error', httpStatus: 502 }, T, T);
  assert.deepEqual([error.failures, error.nextCheckAt - T, isGrace(error, T)], [2, POLL_MS, false]);
  assert.equal(reduce(offline, { kind: 'unreadable' }, T, T).nextCheckAt - T, 2 * POLL_MS);
  assert.equal(reduce(offline, { kind: 'rateLimited', retryAfterMs: null }, T, T).nextCheckAt - T, 2 * POLL_MS);
  assert.equal(reduce(error, { kind: 'offline' }, T, T).failures, 3);
  const quick = reduce(reduce(ok(9), { kind: 'offline' }, T, T), { kind: 'error', httpStatus: 502 }, T, T);
  assert.deepEqual([quick.failures, isGrace(quick, T)], [2, false]);
});

test('a rate limit wait is never cut short', () => {
  const limited = reduce(ok(9), { kind: 'rateLimited', retryAfterMs: 300_000 }, T, T);
  assert.equal(isDue(limited, T + 299_000, false), false);
  assert.equal(isDue(limited, T + 299_000, true), false);
  assert.equal(isDue(limited, T + 300_000, false), true);
});

test('a clock that was set back does not hold up the next check', () => {
  const state = reduce(ok(9), { kind: 'count', count: 9, atLeast: false }, T, T);
  assert.equal(isDue(state, T - 30 * 60_000, false), true);
  assert.equal(isDue(state, T - 30_000, false), false);
});
