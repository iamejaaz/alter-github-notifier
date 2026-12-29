import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';

const store = {};
const calls = [];
globalThis.chrome = {
  runtime: { id: 'abcdefghijklmnopabcdefghijklmnop' },
  storage: {
    session: {
      async get(key) {
        return key in store ? { [key]: structuredClone(store[key]) } : {};
      },
      async set(values) {
        Object.assign(store, structuredClone(values));
      },
    },
  },
  tabs: {
    query: async () => [],
    create: async (options) => {
      calls.push(['create', options.url]);
      return { id: 99 };
    },
    update: async (id) => {
      calls.push(['activate', id]);
    },
    reload: async (id) => {
      calls.push(['reload', id]);
    },
  },
  windows: {
    update: async (id) => {
      calls.push(['focus-window', id]);
    },
  },
};

const tabs = await import('../../extension/lib/tabs.js');
const createTab = chrome.tabs.create;

const INBOX = 'https://github.com/notifications';
const THREAD = 'https://github.com/example-org/widgets/pull/101';
const loaded = (url, extra = {}) => [{ status: 'complete' }, { url, status: 'complete', active: true, windowId: 1, ...extra }];

beforeEach(async () => {
  calls.length = 0;
  for (const id of [1, 2, 3, 4]) await tabs.tabRemoved(id);
  chrome.tabs.query = async () => [];
  chrome.tabs.create = createTab;
});

test('which URLs are the notifications inbox', () => {
  for (const url of [INBOX, `${INBOX}/`, `${INBOX}?query=is%3Aunread`, `${INBOX}?query=repo%3Aexample-org%2Fwidgets#top`]) {
    assert.equal(tabs.isNotificationsUrl(url), true, url);
  }
  for (const url of [
    'https://github.com/notifications/subscriptions',
    'https://github.com/notifications-next',
    'https://github.com/example-org/notifications',
    'https://gist.github.com/notifications',
    'http://github.com/notifications',
    'https://github.com.example.com/notifications',
    'not a url',
    '',
    undefined,
  ]) {
    assert.equal(tabs.isNotificationsUrl(url), false, String(url));
  }
});

test('loading the inbox asks for a check once the page has settled', async () => {
  assert.equal(await tabs.tabUpdated(1, { status: 'loading', url: INBOX }, { url: INBOX, status: 'loading', active: true, windowId: 1 }), false);
  assert.equal(await tabs.tabUpdated(1, ...loaded(INBOX)), true);
  assert.deepEqual(store.tabs, { notifications: [1], viewing: { 1: 1 } });
});

test('an in-page move to the inbox asks for a check', async () => {
  assert.equal(await tabs.tabUpdated(1, { url: INBOX }, { url: INBOX, status: 'complete', active: false, windowId: 1 }), true);
  assert.deepEqual(store.tabs, { notifications: [1], viewing: {} });
});

test('leaving the inbox for another page asks for a check after the new page loads', async () => {
  await tabs.tabUpdated(1, ...loaded(INBOX));
  assert.equal(await tabs.tabUpdated(1, { status: 'loading', url: THREAD }, { url: THREAD, status: 'loading', active: true, windowId: 1 }), false);
  assert.equal(await tabs.tabUpdated(1, ...loaded(THREAD)), true);
  assert.deepEqual(store.tabs, { notifications: [], viewing: {} });
});

test('leaving the inbox for another site asks for a check', async () => {
  await tabs.tabUpdated(1, ...loaded(INBOX));
  assert.equal(await tabs.tabUpdated(1, { status: 'complete' }, { status: 'complete', active: true, windowId: 1 }), true);
});

test('pages that are not the inbox do not ask for a check', async () => {
  assert.equal(await tabs.tabUpdated(2, ...loaded(THREAD)), false);
  assert.equal(await tabs.tabUpdated(2, ...loaded('https://github.com/example-org/widgets')), false);
  assert.equal(await tabs.tabUpdated(2, ...loaded('https://example.com/')), false);
  assert.equal(await tabs.tabUpdated(2, { status: 'complete' }, { status: 'complete', active: true, windowId: 1 }), false);
  assert.equal(await tabs.tabUpdated(2, { title: 'x' }, { url: INBOX, status: 'complete', active: false, windowId: 1 }), false);
});

test('switching away from the inbox asks for a check, other tab switches do not', async () => {
  await tabs.tabUpdated(1, ...loaded(INBOX));
  assert.equal(await tabs.tabActivated({ tabId: 2, windowId: 1 }), true);
  assert.equal(await tabs.tabActivated({ tabId: 3, windowId: 1 }), false);
  assert.equal(await tabs.tabActivated({ tabId: 1, windowId: 1 }), false);
  assert.equal(await tabs.tabActivated({ tabId: 2, windowId: 2 }), false);
  assert.equal(await tabs.tabActivated({ tabId: 3, windowId: 1 }), true);
});

test('closing the inbox tab asks for a check, closing other tabs does not', async () => {
  await tabs.tabUpdated(1, ...loaded(INBOX));
  assert.equal(await tabs.tabRemoved(2), false);
  assert.equal(await tabs.tabRemoved(1), true);
  assert.equal(await tabs.tabRemoved(1), false);
  assert.deepEqual(store.tabs, { notifications: [], viewing: {} });
});

test('events that arrive together do not lose each other', async () => {
  const results = await Promise.all([
    tabs.tabUpdated(1, ...loaded(INBOX)),
    tabs.tabUpdated(2, ...loaded(INBOX, { active: false })),
    tabs.tabUpdated(3, ...loaded(INBOX, { windowId: 2 })),
    tabs.tabRemoved(2),
  ]);
  assert.deepEqual(results, [true, true, true, true]);
  assert.deepEqual(store.tabs, { notifications: [1, 3], viewing: { 1: 1, 2: 3 } });
});

test('click with no inbox tab opens one', async () => {
  await tabs.openNotifications({ id: 5, windowId: 1 });
  assert.deepEqual(calls, [['create', INBOX]]);
});

test('click prefers the inbox tab in the same window and reloads it', async () => {
  chrome.tabs.query = async () => [
    { id: 7, windowId: 2, url: INBOX, lastAccessed: 50 },
    { id: 8, windowId: 1, url: `${INBOX}?query=is%3Aunread`, lastAccessed: 10 },
    { id: 9, windowId: 1, url: 'https://github.com/notifications/subscriptions', lastAccessed: 99 },
  ];
  await tabs.openNotifications({ id: 5, windowId: 1 });
  assert.deepEqual(calls, [['activate', 8], ['focus-window', 1], ['reload', 8]]);
});

test('click falls back to the most recently used inbox tab in another window', async () => {
  chrome.tabs.query = async () => [
    { id: 7, windowId: 2, url: INBOX, lastAccessed: 50 },
    { id: 8, windowId: 3, url: INBOX, lastAccessed: 70 },
  ];
  await tabs.openNotifications({ id: 5, windowId: 1 });
  assert.deepEqual(calls, [['activate', 8], ['focus-window', 3], ['reload', 8]]);
});

test('click opens a new tab when the found tab is gone', async () => {
  chrome.tabs.query = async () => [{ id: 7, windowId: 2, url: INBOX }];
  const update = chrome.tabs.update;
  chrome.tabs.update = async () => {
    throw new Error('No tab with id: 7');
  };
  await tabs.openNotifications({ id: 5, windowId: 1 });
  chrome.tabs.update = update;
  assert.deepEqual(calls, [['create', INBOX]]);
});

test('signed out: click reuses an open sign-in tab, else opens the sign-in page', async () => {
  const login = 'https://github.com/login?return_to=https%3A%2F%2Fgithub.com%2Fnotifications';
  await tabs.openLogin({ id: 5, windowId: 1 });
  assert.deepEqual(calls, [['create', login]]);
  calls.length = 0;
  chrome.tabs.query = async () => [
    { id: 6, windowId: 1, url: 'https://github.com/login/oauth/authorize?client_id=example' },
    { id: 7, windowId: 1, url: 'https://github.com/login' },
  ];
  await tabs.openLogin({ id: 5, windowId: 1 });
  assert.deepEqual(calls, [['activate', 7], ['focus-window', 1]]);
});

test('a second click while the new tab is still loading goes to that tab', async () => {
  const open = [];
  chrome.tabs.query = async () => open;
  chrome.tabs.create = async ({ url }) => {
    calls.push(['create', url]);
    open.push({ id: 21, windowId: 1, url: '', pendingUrl: url, status: 'loading' });
  };
  await Promise.all([tabs.openNotifications({ id: 5, windowId: 1 }), tabs.openNotifications({ id: 5, windowId: 1 })]);
  assert.deepEqual(calls, [['create', INBOX], ['activate', 21], ['focus-window', 1]]);
});

test('a second click on the sign-in badge goes to the sign-in tab that is still loading', async () => {
  const open = [];
  chrome.tabs.query = async () => open;
  chrome.tabs.create = async ({ url }) => {
    calls.push(['create', new URL(url).pathname]);
    open.push({ id: 22, windowId: 1, url: '', pendingUrl: url, status: 'loading' });
  };
  await Promise.all([tabs.openLogin({ id: 5, windowId: 1 }), tabs.openLogin({ id: 5, windowId: 1 })]);
  assert.deepEqual(calls, [['create', '/login'], ['activate', 22], ['focus-window', 1]]);
});

test('a click on a sleeping inbox tab wakes it without a second load', async () => {
  chrome.tabs.query = async () => [{ id: 8, windowId: 1, url: INBOX, discarded: true }];
  await tabs.openNotifications({ id: 5, windowId: 1 });
  assert.deepEqual(calls, [['activate', 8], ['focus-window', 1]]);
});

test('with site access off the click opens the details page of the extension', async () => {
  await tabs.openDetails();
  assert.deepEqual(calls, [['create', 'chrome://extensions/?id=abcdefghijklmnopabcdefghijklmnop']]);
});

test('inbox tabs that were open before the extension started are tracked', async () => {
  delete store.tabs;
  chrome.tabs.query = async () => [
    { id: 11, windowId: 1, url: INBOX, active: true },
    { id: 12, windowId: 2, url: `${INBOX}?query=is%3Aunread`, active: false },
    { id: 13, windowId: 2, url: 'https://github.com/notifications/subscriptions', active: true },
  ];
  const fresh = await import('../../extension/lib/tabs.js?fresh');
  await fresh.watchTabs();
  assert.deepEqual(store.tabs, { notifications: [11, 12], viewing: { 1: 11 } });
  assert.equal(await fresh.tabActivated({ tabId: 2, windowId: 1 }), true);
  assert.equal(await fresh.tabRemoved(12), true);
  assert.deepEqual(store.tabs, { notifications: [11], viewing: {} });
});
