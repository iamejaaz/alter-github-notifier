import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { checkApi } from '../../extension/lib/api.js';

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

function answer(response) {
  const calls = [];
  globalThis.fetch = async (...args) => {
    calls.push(args);
    if (response instanceof Error) throw response;
    return response;
  };
  return calls;
}

const json = (body, init = {}) =>
  new Response(typeof body === 'string' ? body : JSON.stringify(body), {
    status: 200,
    ...init,
    headers: { 'content-type': 'application/json', ...init.headers },
  });
const link = (last) =>
  `<https://api.github.com/notifications?per_page=1&page=2>; rel="next", <https://api.github.com/notifications?per_page=1&page=${last}>; rel="last"`;
const thread = { id: '1', unread: true, subject: { title: 'Example thread' } };

test('sends the token only as a bearer header, without cookies, one item per page', async () => {
  const calls = answer(json([]));
  await checkApi('example-token');
  const [url, options] = calls[0];
  assert.equal(url, 'https://api.github.com/notifications?per_page=1');
  assert.equal(options.credentials, 'omit');
  assert.equal(options.cache, 'no-store');
  assert.deepEqual(options.headers, {
    Accept: 'application/vnd.github+json',
    Authorization: 'Bearer example-token',
    'X-GitHub-Api-Version': '2022-11-28',
  });
});

test('no Link header: zero or one', async () => {
  answer(json([]));
  assert.deepEqual(await checkApi('t'), { kind: 'count', count: 0, atLeast: false, via: 'api', pollMs: null });
  answer(json([thread]));
  assert.equal((await checkApi('t')).count, 1);
});

test('Link header: the last page number is the count', async () => {
  answer(json([thread], { headers: { link: link(137), 'x-poll-interval': '60' } }));
  assert.deepEqual(await checkApi('t'), { kind: 'count', count: 137, atLeast: false, via: 'api', pollMs: 60_000 });
  answer(json([thread], { headers: { link: link(2) } }));
  assert.equal((await checkApi('t')).count, 2);
  answer(json([thread], { headers: { link: '<https://api.github.com/notifications?page=4012&per_page=1>; rel="last"' } }));
  assert.equal((await checkApi('t')).count, 4012);
});

test('a Link header without a last page falls back to the body', async () => {
  answer(json([thread], { headers: { link: '<https://api.github.com/notifications?per_page=1&page=1>; rel="prev"' } }));
  assert.equal((await checkApi('t')).count, 1);
});

test('X-Poll-Interval is passed on', async () => {
  answer(json([], { headers: { 'x-poll-interval': '120' } }));
  assert.equal((await checkApi('t')).pollMs, 120_000);
  answer(json([], { headers: { 'x-poll-interval': 'soon' } }));
  assert.equal((await checkApi('t')).pollMs, null);
});

test('401, 403 and 404 mean the token is refused', async () => {
  for (const status of [401, 403, 404]) {
    answer(json({ message: 'Bad credentials' }, { status }));
    assert.deepEqual(await checkApi('t'), { kind: 'tokenInvalid', httpStatus: status });
  }
});

test('rate limits: 429, 403 with Retry-After, 403 with no quota left', async () => {
  answer(json({ message: 'slow down' }, { status: 429, headers: { 'retry-after': '90' } }));
  assert.deepEqual(await checkApi('t'), { kind: 'rateLimited', retryAfterMs: 90_000 });

  answer(json({ message: 'secondary rate limit' }, { status: 403, headers: { 'retry-after': '60' } }));
  assert.deepEqual(await checkApi('t'), { kind: 'rateLimited', retryAfterMs: 60_000 });

  const reset = Math.floor(Date.now() / 1000) + 900;
  answer(json({ message: 'API rate limit exceeded' }, { status: 403, headers: { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': String(reset) } }));
  const limited = await checkApi('t');
  assert.equal(limited.kind, 'rateLimited');
  assert.ok(limited.retryAfterMs > 890_000 && limited.retryAfterMs <= 900_000, `wait ${limited.retryAfterMs}`);

  answer(json({ message: 'API rate limit exceeded' }, { status: 403, headers: { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': '1' } }));
  assert.deepEqual(await checkApi('t'), { kind: 'rateLimited', retryAfterMs: null });
});

test('server errors keep their status', async () => {
  answer(json({ message: 'Server Error' }, { status: 502 }));
  assert.deepEqual(await checkApi('t'), { kind: 'error', httpStatus: 502 });
});

test('an answer that is not a list is unreadable, never zero', async () => {
  answer(json({ message: 'unexpected' }));
  assert.deepEqual(await checkApi('t'), { kind: 'unreadable', reason: 'api-shape' });
  answer(json('<html>proxy login</html>'));
  assert.deepEqual(await checkApi('t'), { kind: 'unreadable', reason: 'api-shape' });
});

test('network failure and timeout are offline', async () => {
  answer(new TypeError('Failed to fetch'));
  assert.deepEqual(await checkApi('t'), { kind: 'offline' });
  answer(new DOMException('The operation timed out.', 'TimeoutError'));
  assert.deepEqual(await checkApi('t'), { kind: 'offline' });
});
