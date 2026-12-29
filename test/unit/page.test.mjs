import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { readNotificationsPage } from '../../extension/lib/page.js';

const fixture = (name) => fs.readFileSync(new URL(`../fixtures/${name}`, import.meta.url), 'utf8');
const read = (name, complete = true) => readNotificationsPage(fixture(name), { complete });
const counted = (count, via, atLeast = false) => ({ kind: 'count', count, atLeast, via });

test('zero unread: empty list and no counter', () => {
  assert.deepEqual(read('zero.html'), counted(0, 'empty'));
});

test('zero unread: counter that says 0 and an empty list', () => {
  assert.deepEqual(read('zero-with-counter.html'), counted(0, 'empty'));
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

test('renamed counter and row classes: the count is still the number in the Inbox item', () => {
  const html = fixture('many.html')
    .replace(/count text-normal|Counter/g, 'prc-CounterLabel')
    .replaceAll('notifications-list-item', 'thread-row');
  assert.deepEqual(readNotificationsPage(html, { complete: true }), counted(37, 'inbox'));
});

test('an error box or a list that loads later in place of the list: unreadable, not zero', () => {
  for (const replacement of ['<div class="flash flash-error">Something went wrong.</div>', '<include-fragment src="/notifications/list"></include-fragment>']) {
    const html = fixture('zero.html').replace(/<div class="js-notifications-list[\s\S]*?<\/div>\s*<\/div>/, replacement);
    assert.deepEqual(readNotificationsPage(html, { complete: true }), { kind: 'unreadable', reason: 'no-empty-list' });
  }
});

test('two numbers in the Inbox item: unreadable', () => {
  const html = fixture('zero-with-counter.html').replace('>0</span>', '>2</span> <span>39</span>');
  assert.deepEqual(readNotificationsPage(html, { complete: true }), { kind: 'unreadable', reason: 'bad-counter' });
});

test('copies of the Inbox item inside comments, templates and scripts are ignored', () => {
  const copy = '<a href="/notifications">Inbox <span class="count">5</span></a>';
  for (const hidden of [`<!-- ${copy} -->`, `<template>${copy}</template>`, `<script>var t = '${copy}';</script>`, `<style>/* ${copy} */</style>`]) {
    const html = fixture('many.html').replace('<body', `${hidden}<body`);
    assert.deepEqual(readNotificationsPage(html, { complete: true }), counted(37, 'inbox'), hidden.slice(0, 12));
  }
});

test('an Inbox item without a number does not hide a later one that has it', () => {
  const html = fixture('many.html').replace('<span class="count text-normal">37</span>', '');
  assert.deepEqual(readNotificationsPage(html, { complete: true }), counted(37, 'inbox'));
});

test('a select-all button without a number does not hide the one that has it', () => {
  const html = fixture('select-all-only.html').replace('<div class="js-check-all-container">', '<div class="js-check-all-container"><button class="d-sm-none js-notifications-mark-all">Select all</button>');
  assert.deepEqual(readNotificationsPage(html, { complete: true }), counted(12, 'select-all'));
});

test('broken markup is read in linear time', () => {
  const size = 400_000;
  for (const unit of ['<a ', '<a>', '<a href="/notifications">', '<', '<!-- ', '<script>', 'class="x ', '<button class="js-notifications-mark-all">']) {
    const html = unit.repeat(Math.ceil(size / unit.length));
    const before = process.cpuUsage();
    assert.equal(readNotificationsPage(html, { complete: true }).kind, 'unreadable');
    const used = process.cpuUsage(before);
    assert.ok((used.user + used.system) / 1000 < 3000, `${unit}: ${(used.user + used.system) / 1000} ms`);
  }
});

test('a counter that says 0 while the page lists notifications is not trusted', () => {
  const zeroed = fixture('many.html').replace(/>37<\/span>/g, '>0</span>');
  assert.deepEqual(readNotificationsPage(zeroed, { complete: true }), counted(37, 'select-all'));
  const cut = zeroed.slice(0, zeroed.indexOf('notifications-list-item') + 30);
  assert.deepEqual(readNotificationsPage(cut, { complete: false }), counted(37, 'select-all'));
  const noTotal = zeroed.replace('Select all 37 notifications', 'Select all 0 notifications');
  assert.deepEqual(readNotificationsPage(noTotal, { complete: true }), { kind: 'unreadable', reason: 'no-total' });
  const noList = fixture('zero-with-counter.html').replace(' js-notifications-blankslate', '');
  assert.deepEqual(readNotificationsPage(noList, { complete: true }), { kind: 'unreadable', reason: 'no-empty-list' });
});

test('list rows anywhere in the page, even hidden ones, block zero', () => {
  const html = fixture('zero.html').replace('<body', '<template><li class="notifications-list-item"></li></template><body');
  assert.deepEqual(readNotificationsPage(html, { complete: true }), { kind: 'unreadable', reason: 'no-total' });
});

test('copies inside noscript and textarea are ignored', () => {
  const copy = '<a href="/notifications">Inbox <span class="count">5</span></a>';
  for (const hidden of [`<noscript>${copy}</noscript>`, `<textarea>${copy}</textarea>`, `<TEMPLATE shadowrootmode="open">${copy}</TEMPLATE >`]) {
    const html = fixture('many.html').replace('<body', `${hidden}<body`);
    assert.deepEqual(readNotificationsPage(html, { complete: true }), counted(37, 'inbox'), hidden.slice(0, 24));
  }
});

test('a hidden block that never closes hides the rest of the page', () => {
  const html = fixture('many.html').replace('<body', '<template><body');
  assert.deepEqual(readNotificationsPage(html, { complete: true }), { kind: 'unreadable', reason: 'no-total' });
});

test('a page cut anywhere before the first row gives no count or the whole count', () => {
  for (const [name, expected] of [['thousands.html', 1234], ['capped.html', 5000]]) {
    const html = fixture(name);
    for (let cut = 0; cut <= html.indexOf('notifications-list-item'); cut += 1) {
      const result = readNotificationsPage(html.slice(0, cut), { complete: false });
      if (result.kind === 'count') assert.equal(result.count, expected, `${name} cut at ${cut}`);
    }
  }
});
