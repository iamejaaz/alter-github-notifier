import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { hasStopMarker, readNotificationsPage } from '../../extension/lib/page.js';

const fixture = (name) => fs.readFileSync(new URL(`../fixtures/${name}`, import.meta.url), 'utf8');
const read = (name, complete = true) => readNotificationsPage(fixture(name), { complete });
const counted = (count, via, atLeast = false) => ({ kind: 'count', count, atLeast, via });

test('zero unread: empty list and no counter', () => {
  assert.deepEqual(read('zero.html'), counted(0, 'empty'));
});

test('zero unread: counter that says 0', () => {
  assert.deepEqual(read('zero-with-counter.html'), counted(0, 'inbox'));
});

test('one unread', () => {
  assert.deepEqual(read('one.html'), counted(1, 'inbox'));
});

test('many unread', () => {
  assert.deepEqual(read('many.html'), counted(37, 'inbox'));
});

test('more than one page: the total, not the 25 listed', () => {
  const html = fixture('more-than-a-page.html');
  assert.equal(html.match(/<li class="notifications-list-item/g).length, 25);
  assert.deepEqual(readNotificationsPage(html, { complete: true }), counted(137, 'inbox'));
});

test('thousands separator', () => {
  assert.deepEqual(read('thousands.html'), counted(1234, 'inbox'));
});

test('capped total is a lower bound', () => {
  assert.deepEqual(read('capped.html'), counted(5000, 'inbox', true));
});

test('sidebar counter missing: falls back to the select-all total', () => {
  assert.deepEqual(read('select-all-only.html'), counted(12, 'select-all'));
});

test('zero unread page without the Inbox item: unreadable, not zero', () => {
  assert.deepEqual(read('zero-without-sidebar.html'), { kind: 'unreadable', reason: 'no-inbox-link' });
});

test('no counter, no list items and no empty-list marker: unreadable, not zero', () => {
  const html = fixture('zero.html').replace(' js-notifications-blankslate', '');
  assert.deepEqual(readNotificationsPage(html, { complete: true }), { kind: 'unreadable', reason: 'no-empty-list' });
});

test('the header and breadcrumb links to /notifications are not the Inbox item', () => {
  const html = fixture('many.html');
  assert.ok(html.indexOf('appHeaderButton') < html.indexOf('Inbox'));
  assert.deepEqual(readNotificationsPage(html.replace(/<nav aria-label="Notifications[\s\S]*?<\/nav>/g, ''), { complete: true }), counted(37, 'select-all'));
});

test('list items but no total anywhere: unreadable, not zero', () => {
  assert.deepEqual(read('no-totals.html'), { kind: 'unreadable', reason: 'no-total' });
});

test('changed page: unreadable, not zero', () => {
  assert.deepEqual(read('changed.html'), { kind: 'unreadable', reason: 'no-inbox-link' });
});

test('another signed-in page: unreadable', () => {
  assert.deepEqual(read('other-page.html'), { kind: 'unreadable', reason: 'no-inbox-link' });
});

test('signed out: login page', () => {
  assert.deepEqual(read('signed-out.html'), { kind: 'signedOut' });
});

test('empty and junk input: unreadable', () => {
  assert.equal(readNotificationsPage('', { complete: true }).kind, 'unreadable');
  assert.equal(readNotificationsPage('<html><body>Bad gateway</body></html>', { complete: true }).kind, 'unreadable');
});

test('zero is only trusted for a complete page', () => {
  const html = fixture('zero.html');
  assert.deepEqual(readNotificationsPage(html, { complete: false }), { kind: 'unreadable', reason: 'incomplete' });
  assert.deepEqual(readNotificationsPage(html.replace('</html>', ''), { complete: true }), {
    kind: 'unreadable',
    reason: 'not-confirmed',
  });
});

test('zero needs the signed-in marker', () => {
  const html = fixture('zero.html').replace(/<meta name="user-login"[^>]*>/, '');
  assert.deepEqual(readNotificationsPage(html, { complete: true }), { kind: 'unreadable', reason: 'not-confirmed' });
});

test('a counter that is not a number: unreadable', () => {
  const html = fixture('zero-with-counter.html').replace('>0</span>', '>many</span>');
  assert.deepEqual(readNotificationsPage(html, { complete: true }), { kind: 'unreadable', reason: 'bad-counter' });
});

test('page cut before the list: count is still read from the sidebar', () => {
  const html = fixture('more-than-a-page.html');
  const cut = html.slice(0, html.indexOf('notifications-list-item') + 30);
  assert.equal(hasStopMarker(cut), true);
  assert.deepEqual(readNotificationsPage(cut, { complete: false }), counted(137, 'inbox'));
});

test('page cut before the sidebar: unreadable', () => {
  const html = fixture('many.html');
  assert.deepEqual(readNotificationsPage(html.slice(0, html.indexOf('<nav')), { complete: false }), {
    kind: 'unreadable',
    reason: 'incomplete',
  });
});

test('markup variations: quotes, attribute order, Counter class, absolute link', () => {
  const html = `<html><head><meta content='octo-example' name='user-login'></head><body>
    <a class='x' data-href="/elsewhere" href='https://github.com/notifications'><span>Inbox</span> <span class="Counter">1,024</span></a>
    </body></html>`;
  assert.deepEqual(readNotificationsPage(html, { complete: true }), counted(1024, 'inbox'));
});

test('a link to /notifications that is not the Inbox item is ignored', () => {
  const html = `<html><head><meta name="user-login" content="octo-example"></head><body>
    <a href="/notifications"><span class="count">9</span> alerts</a>
    </body></html>`;
  assert.deepEqual(readNotificationsPage(html, { complete: true }), { kind: 'unreadable', reason: 'no-inbox-link' });
});

test('counts in other sidebar rows are not taken for the Inbox', () => {
  const html = fixture('zero.html').replace(
    /(Participating)(\s*<\/div>)/,
    '$1\n<span class="count text-normal">3</span>$2',
  );
  assert.deepEqual(readNotificationsPage(html, { complete: true }), counted(0, 'empty'));
});

test('stop marker search is incremental', () => {
  assert.equal(hasStopMarker('aaa notifications-list-item', 0), true);
  assert.equal(hasStopMarker('aaa notifications-list-', 0), false);
  assert.equal(hasStopMarker('aaa notifications-list-item', 23), true);
});
