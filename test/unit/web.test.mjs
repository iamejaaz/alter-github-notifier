import assert from 'node:assert/strict';
import fs from 'node:fs';
import { afterEach, test } from 'node:test';
import { LOGIN_URL, NOTIFICATIONS_URL, checkWeb } from '../../extension/lib/web.js';
import { notificationsPage } from '../pages.mjs';

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

const fixture = (name) => fs.readFileSync(new URL(`../fixtures/${name}`, import.meta.url), 'utf8');

function streamed(text, chunkBytes, { failAfter = Infinity } = {}) {
  const bytes = new TextEncoder().encode(text);
  const stats = { pulled: 0, cancelled: false };
  const body = new ReadableStream(
    {
      pull(controller) {
        if (stats.pulled >= failAfter) throw new TypeError('network error');
        const start = stats.pulled * chunkBytes;
        if (start >= bytes.length) return controller.close();
        controller.enqueue(bytes.slice(start, start + chunkBytes));
        stats.pulled += 1;
      },
      cancel() {
        stats.cancelled = true;
      },
    },
    { highWaterMark: 0 },
  );
  return { response: new Response(body, { status: 200 }), stats, chunks: Math.ceil(bytes.length / chunkBytes) };
}

function answer(response) {
  const calls = [];
  globalThis.fetch = async (...args) => {
    calls.push(args);
    if (response instanceof Error) throw response;
    return response;
  };
  return calls;
}

test('asks for the unread view with the browser sign-in and does not follow redirects', async () => {
  const calls = answer(new Response(fixture('many.html')));
  await checkWeb();
  const [url, options] = calls[0];
  assert.equal(url, 'https://github.com/notifications?query=is%3Aunread');
  assert.deepEqual(
    [options.credentials, options.redirect, options.cache, options.headers.Accept],
    ['include', 'manual', 'no-store', 'text/html'],
  );
  assert.ok(options.signal instanceof AbortSignal);
  assert.equal(new URL(NOTIFICATIONS_URL).pathname, '/notifications');
  assert.equal(new URL(LOGIN_URL).searchParams.get('return_to'), NOTIFICATIONS_URL);
});

test('large page: stops reading once the count is known', async () => {
  const page = notificationsPage(137, { padding: 30_000 });
  const { response, stats, chunks } = streamed(page, 16_384);
  answer(response);
  assert.deepEqual(await checkWeb(), { kind: 'count', count: 137, atLeast: false, via: 'inbox' });
  assert.equal(stats.cancelled, true);
  assert.ok(stats.pulled <= 2, `pulled ${stats.pulled} of ${chunks} chunks`);
  assert.ok(chunks > 40);
});

test('tiny chunks: markers and characters split across chunks are still read', async () => {
  const page = fixture('thousands.html').replace('Inbox', 'Inbox \u00a0');
  for (const size of [1, 7, 64]) {
    answer(streamed(page, size).response);
    assert.deepEqual(await checkWeb(), { kind: 'count', count: 1234, atLeast: false, via: 'inbox' });
  }
});

test('zero is read from the whole page', async () => {
  const { response, stats } = streamed(fixture('zero.html'), 512);
  answer(response);
  assert.deepEqual(await checkWeb(), { kind: 'count', count: 0, atLeast: false, via: 'empty' });
  assert.equal(stats.cancelled, false);
});

test('items without any total: reads on to the end, then unreadable', async () => {
  const { response, stats, chunks } = streamed(fixture('no-totals.html'), 1024);
  answer(response);
  assert.deepEqual(await checkWeb(), { kind: 'unreadable', reason: 'no-total' });
  assert.equal(stats.pulled, chunks);
});

test('changed page: unreadable', async () => {
  answer(new Response(fixture('changed.html')));
  assert.deepEqual(await checkWeb(), { kind: 'unreadable', reason: 'no-inbox-link' });
});

test('redirect means signed out', async () => {
  answer({ type: 'opaqueredirect', status: 0, ok: false, headers: new Headers() });
  assert.deepEqual(await checkWeb(), { kind: 'signedOut' });
  answer({ type: 'basic', status: 302, ok: false, headers: new Headers() });
  assert.deepEqual(await checkWeb(), { kind: 'signedOut' });
});

test('a login page served with 200 means signed out', async () => {
  answer(new Response(fixture('signed-out.html')));
  assert.deepEqual(await checkWeb(), { kind: 'signedOut' });
});

test('429: rate limited, with and without Retry-After', async () => {
  answer(new Response('Whoa there!', { status: 429, headers: { 'retry-after': '120' } }));
  assert.deepEqual(await checkWeb(), { kind: 'rateLimited', retryAfterMs: 120_000 });
  answer(new Response('Whoa there!', { status: 429 }));
  assert.deepEqual(await checkWeb(), { kind: 'rateLimited', retryAfterMs: null });
  answer(new Response('Whoa there!', { status: 429, headers: { 'retry-after': 'Wed, 21 Oct 2026 07:28:00 GMT' } }));
  assert.deepEqual(await checkWeb(), { kind: 'rateLimited', retryAfterMs: null });
});

test('server errors keep their status', async () => {
  for (const status of [500, 503, 404]) {
    answer(new Response('error', { status }));
    assert.deepEqual(await checkWeb(), { kind: 'error', httpStatus: status });
  }
});

test('network failure is offline, also when it happens in the middle of the page', async () => {
  answer(new TypeError('Failed to fetch'));
  assert.deepEqual(await checkWeb(), { kind: 'offline' });
  answer(streamed(fixture('zero.html'), 512, { failAfter: 2 }).response);
  assert.deepEqual(await checkWeb(), { kind: 'offline' });
});

test('timeout is offline', async () => {
  answer(new DOMException('The operation timed out.', 'TimeoutError'));
  assert.deepEqual(await checkWeb(), { kind: 'offline' });
});

function realLayout(unread) {
  const page = notificationsPage(unread, { padding: 30_000 })
    .replace('<body', `<p>${'x'.repeat(75_000)}</p><body`)
    .replace('<div class="main">', `<div class="main"><p>${'y'.repeat(100_000)}</p>`);
  return { page, counter: page.indexOf('</nav>'), rows: page.indexOf('notifications-list-item') };
}

test('the download stops soon after the Inbox number, long before the first row', async () => {
  const { page, counter, rows } = realLayout(137);
  assert.ok(counter > 75_000 && rows - counter > 100_000);
  for (const size of [1_460, 16_384, 65_536]) {
    const { response, stats } = streamed(page, size);
    answer(response);
    assert.deepEqual(await checkWeb(), { kind: 'count', count: 137, atLeast: false, via: 'inbox' });
    assert.equal(stats.cancelled, true);
    assert.ok(stats.pulled * size <= counter + 16_384 + 2 * size, `${size}: read ${stats.pulled * size} of ${page.length}`);
  }
});

test('a connection that drops after the Inbox number still gives the count', async () => {
  const { page, counter } = realLayout(137);
  const size = 16_384;
  answer(streamed(page, size, { failAfter: Math.ceil(counter / size) + 3 }).response);
  assert.deepEqual(await checkWeb(), { kind: 'count', count: 137, atLeast: false, via: 'inbox' });
});

test('a page that never ends is given up at the size limit', async () => {
  const { response, stats } = streamed(`<html><body>${'z'.repeat(2_100_000)}`, 65_536);
  answer(response);
  const before = process.cpuUsage();
  assert.deepEqual(await checkWeb(), { kind: 'unreadable', reason: 'too-large' });
  const used = process.cpuUsage(before);
  assert.equal(stats.cancelled, true);
  assert.ok((used.user + used.system) / 1000 < 2000, `${(used.user + used.system) / 1000} ms`);
});
