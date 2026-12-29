import assert from 'node:assert/strict';
import { test } from 'node:test';
import { COLORS, badgeFor } from '../../extension/lib/badge.js';
import { INITIAL_STATE } from '../../extension/lib/state.js';

const T = 1_800_000_000_000;
const time = (at) => `t+${Math.round((at - T) / 60_000)}m`;
const badge = (state) => badgeFor({ ...INITIAL_STATE, checkedAt: T, ...state }, T, time);
const counted = (count, atLeast = false) => badge({ status: 'ok', count, atLeast, countAt: T });

test('before the first check: a grey ellipsis, not an empty badge that would read as zero', () => {
  assert.deepEqual(badge({}), { text: '\u2026', color: COLORS.muted, title: 'Checking GitHub notifications' });
});

test('zero: no badge', () => {
  assert.deepEqual(counted(0), { text: '', color: COLORS.count, title: 'No unread GitHub notifications' });
});

test('counts: singular, plural, thousands', () => {
  assert.deepEqual([counted(1).text, counted(1).title], ['1', '1 unread GitHub notification']);
  assert.deepEqual([counted(37).text, counted(37).title], ['37', '37 unread GitHub notifications']);
  assert.deepEqual([counted(9999).text, counted(9999).title], ['9999', '9,999 unread GitHub notifications']);
  assert.equal(counted(37).color, COLORS.count);
});

test('large counts stay within four characters, exact number in the tooltip', () => {
  assert.deepEqual([counted(10_000).text, counted(10_000).title], ['10k+', '10,000 unread GitHub notifications']);
  assert.equal(counted(12_345).text, '12k+');
  assert.equal(counted(250_000).text, '99k+');
  for (const count of [1, 99, 999, 9999, 10_000, 99_999, 1_000_000]) assert.ok(counted(count).text.length <= 4);
});

test('a lower bound shows a plus where it fits and says more than', () => {
  assert.deepEqual([counted(99, true).text, counted(99, true).title], ['99+', 'More than 99 unread GitHub notifications']);
  assert.deepEqual([counted(999, true).text, counted(1000, true).text], ['999+', '1k+']);
  assert.deepEqual([counted(5000, true).text, counted(5000, true).title], ['5k+', 'More than 5,000 unread GitHub notifications']);
  assert.deepEqual([counted(0, true).text, counted(0, true).title], ['0+', 'More than 0 unread GitHub notifications']);
});

test('signed out', () => {
  assert.deepEqual(badge({ status: 'signedOut' }), {
    text: '!',
    color: COLORS.attention,
    title: 'Signed out of GitHub. Click to sign in.',
  });
});

test('offline: one failure keeps a fresh count, later it says off with the last count', () => {
  const fresh = badge({ status: 'offline', failures: 1, count: 14, countAt: T - 60_000 });
  assert.deepEqual([fresh.text, fresh.color], ['14', COLORS.count]);
  const off = badge({ status: 'offline', failures: 2, count: 14, countAt: T - 120_000 });
  assert.deepEqual(off, { text: 'off', color: COLORS.muted, title: 'Offline. Cannot reach GitHub. Last count: 14 at t+-2m.' });
  const never = badge({ status: 'offline', failures: 1 });
  assert.deepEqual([never.text, never.title], ['off', 'Offline. Cannot reach GitHub.']);
});

test('rate limited: unknown count and the next check time', () => {
  assert.deepEqual(badge({ status: 'rateLimited', failures: 1, count: 16, countAt: T, nextCheckAt: T + 600_000 }), {
    text: '?',
    color: COLORS.muted,
    title: 'GitHub asked to slow down. Next check at t+10m. Last count: 16 at t+0m.',
  });
});

test('server error', () => {
  const shown = badge({ status: 'error', failures: 3, httpStatus: 503, nextCheckAt: T + 120_000 });
  assert.deepEqual(shown, { text: '?', color: COLORS.muted, title: 'GitHub returned an error (HTTP 503). Next check at t+2m.' });
});

test('unreadable page is unknown, never zero', () => {
  const shown = badge({ status: 'unreadable', failures: 1 });
  assert.equal(shown.text, '?');
  assert.match(shown.title, /^Cannot read the count from GitHub\./);
  assert.match(badge({ status: 'unreadable', failures: 1, reason: 'no-inbox-link' }).title, /^Cannot read the count from GitHub \(no-inbox-link\)\./);
});

test('site access turned off', () => {
  const shown = badge({ status: 'noAccess' });
  assert.deepEqual([shown.text, shown.color], ['!', COLORS.attention]);
  assert.equal(shown.title, 'Site access to github.com is turned off for this extension. Click to open its details and turn it on.');
});

test('every state has a tooltip and a badge of at most four characters', () => {
  for (const status of ['unknown', 'ok', 'signedOut', 'noAccess', 'offline', 'rateLimited', 'error', 'unreadable', 'future']) {
    const shown = badge({ status, count: status === 'ok' ? 3 : null, failures: 2 });
    assert.ok(shown.title.length > 0);
    assert.ok(shown.text.length <= 4);
  }
});

test('times in the tooltip say the day when it is not today', () => {
  const noon = new Date(2026, 11, 29, 12, 0).getTime();
  const state = (countAt) => ({ ...INITIAL_STATE, status: 'offline', failures: 2, count: 14, countAt, checkedAt: noon });
  const today = badgeFor(state(noon - 60 * 60_000), noon).title;
  const yesterday = badgeFor(state(noon - 26 * 60 * 60_000), noon).title;
  assert.match(today, /Last count: 14 at 11[:.]00/);
  assert.doesNotMatch(today, /28|29/);
  assert.match(yesterday, /Last count: 14 at .*28/);
});
