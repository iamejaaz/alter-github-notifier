import assert from 'node:assert/strict';
import path from 'node:path';
import { API_TOKEN } from '../fake-github.mjs';
import { OUTPUT, sleep, waitFor } from './harness.mjs';

const BLUE = '#0969da';
const AMBER = '#9a6700';
const GREY = '#6e7781';
const NOTIFICATIONS = 'https://github.com/notifications';
const LOGIN = 'https://github.com/login?return_to=https%3A%2F%2Fgithub.com%2Fnotifications';

const webRequests = (github) => github.requests.filter((request) => request.host === 'github.com');
const apiRequests = (github) => github.requests.filter((request) => request.host === 'api.github.com');
const count = (pages, url) => pages.filter((page) => page === url).length;

function visibility(page) {
  return page.evaluate(() => document.visibilityState).catch(() => null);
}

async function settle(page) {
  await sleep(600);
  await page.waitForLoadState('load');
}

async function signedIn(context, unread) {
  context.github.state.unread = unread;
  const session = await context.open();
  const tab = await session.signIn();
  await session.waitBadge((badge) => badge.status === 'ok' && badge.state.count === unread);
  return { session, tab };
}

async function expectCount(session, github, unread, expected) {
  github.state.unread = unread;
  await sleep(2100);
  await session.checkNow();
  const badge = await session.badge();
  assert.equal(badge.status, 'ok');
  assert.equal(badge.text, expected.text);
  assert.equal(badge.title, expected.title);
  if (expected.text) assert.equal(badge.color, BLUE);
  return badge;
}

export const scenarios = [
  {
    name: 'signed out, sign in, count states',
    async run(context) {
      const { github } = context;
      github.state.unread = 7;
      const session = await context.open();

      let badge = await session.waitBadge((value) => value.status === 'signedOut');
      assert.deepEqual([badge.text, badge.color, badge.title], ['!', AMBER, 'Signed out of GitHub. Click to sign in.']);
      assert.equal(webRequests(github).at(-1).signedIn, false);
      context.step('signed out: badge "!" amber, tooltip says click to sign in');

      await session.clickIcon(session.control);
      await waitFor(() => session.tabs(), (tabs) => tabs.includes(LOGIN), { what: 'login tab' });
      await session.control.bringToFront();
      await session.clickIcon(session.control);
      await sleep(700);
      assert.equal(count(session.tabs(), LOGIN), 1);
      context.step('signed out: click opens the sign-in page, a second click reuses that tab');

      const login = session.context.pages().find((page) => page.url() === LOGIN);
      await login.fill('#login_field', 'octo-example');
      await login.fill('#password', 'not-a-real-password');
      await login.click('input[type=submit]');
      await login.waitForURL(NOTIFICATIONS);
      badge = await session.waitBadge((value) => value.status === 'ok');
      assert.deepEqual([badge.text, badge.color, badge.title], ['7', BLUE, '7 unread GitHub notifications']);
      assert.equal(webRequests(github).at(-1).signedIn, true);
      context.step('after sign-in the badge shows 7 with no other action (Lax and Strict cookies reached the fake server)');

      await expectCount(session, github, 0, { text: '', title: 'No unread GitHub notifications' });
      context.step('zero: no badge');
      await expectCount(session, github, 1, { text: '1', title: '1 unread GitHub notification' });
      const many = await expectCount(session, github, 137, { text: '137', title: '137 unread GitHub notifications' });
      assert.equal(many.state.via, 'inbox');
      const last = webRequests(github).at(-1);
      assert.ok(last.sentBytes < last.pageBytes / 4, `read ${last.sentBytes} of ${last.pageBytes} bytes`);
      context.step(`137 (more than one page of 25): exact count, read stopped after ${last.sentBytes} of ${last.pageBytes} bytes`);
      await expectCount(session, github, 1234, { text: '1234', title: '1,234 unread GitHub notifications' });
      await expectCount(session, github, 12345, { text: '12k+', title: '12,345 unread GitHub notifications' });
      context.step('large counts: 1234 and 12k+, exact number in the tooltip');

      github.state.label = '5,000+';
      await expectCount(session, github, 5000, { text: '5000', title: 'More than 5,000 unread GitHub notifications' });
      github.state.label = undefined;

      github.state.web = 'selectAllOnly';
      const fallback = await expectCount(session, github, 12, { text: '12', title: '12 unread GitHub notifications' });
      assert.equal(fallback.state.via, 'select-all');
      context.step('sidebar counter missing: count read from the second marker');

      for (const [mode, reason] of [['changed', 'no-inbox-link'], ['noTotals', 'no-total']]) {
        github.state.web = mode;
        await sleep(2100);
        await session.checkNow();
        badge = await session.badge();
        assert.deepEqual([badge.status, badge.text, badge.color, badge.state.reason], ['unreadable', '?', GREY, reason]);
        assert.match(badge.title, /^Cannot read the count from GitHub/);
      }
      context.step('changed page and page without a total: badge "?" grey, never zero');

      github.state.web = 'normal';
      await expectCount(session, github, 3, { text: '3', title: '3 unread GitHub notifications' });
      context.step('readable page again: count is back');
    },
  },

  {
    name: 'click opens or focuses the notifications tab',
    async run(context) {
      const { github } = context;
      const { session, tab } = await signedIn(context, 4);
      await tab.close();
      await sleep(300);

      await session.control.bringToFront();
      await session.clickIcon(session.control);
      await waitFor(() => session.tabs(), (tabs) => count(tabs, NOTIFICATIONS) === 1, { what: 'notifications tab' });
      context.step('no notifications tab open: click opens https://github.com/notifications');

      const opened = session.context.pages().find((page) => page.url() === NOTIFICATIONS);
      await session.control.bringToFront();
      const loads = webRequests(github).filter((request) => request.query === '').length;
      const total = session.tabs().length;
      await session.clickIcon(session.control);
      await waitFor(() => visibility(opened), (state) => state === 'visible', { what: 'tab focus' });
      await waitFor(() => webRequests(github).filter((request) => request.query === '').length, (value) => value === loads + 1, { what: 'tab reload' });
      assert.equal(session.tabs().length, total);
      await settle(opened);
      context.step('notifications tab already open in the background: click focuses and reloads it, no new tab');

      await opened.goto(`${NOTIFICATIONS}?query=is%3Aunread`);
      await session.control.bringToFront();
      await session.clickIcon(session.control);
      await waitFor(() => visibility(opened), (state) => state === 'visible', { what: 'tab focus' });
      assert.equal(session.tabs().length, total);
      await settle(opened);
      assert.equal(opened.url(), `${NOTIFICATIONS}?query=is%3Aunread`);
      context.step('a filtered notifications tab counts as open and keeps its filter');

      const windowOpened = session.context.waitForEvent('page');
      await session.control.evaluate(() => chrome.windows.create({ url: chrome.runtime.getURL('options.html'), type: 'normal' }));
      const secondWindow = await windowOpened;
      await secondWindow.waitForLoadState('load');
      const before = session.tabs().length;
      await session.clickIcon(secondWindow);
      await waitFor(() => visibility(opened), (state) => state === 'visible', { what: 'focus from the other window' });
      await settle(opened);
      assert.equal(session.tabs().length, before);
      context.step('click from a second window: goes to the existing tab in the first window, no new tab');

      await secondWindow.close();
      await opened.goto('https://github.com/notifications/subscriptions');
      await session.control.bringToFront();
      await session.clickIcon(session.control);
      await waitFor(() => session.tabs(), (tabs) => count(tabs, NOTIFICATIONS) === 1, { what: 'new notifications tab' });
      context.step('a tab on /notifications/subscriptions is not the inbox: click opens the inbox');
    },
  },

  {
    name: 'updates right away on tab visit, leave and close',
    async run(context) {
      const { github } = context;
      const { session, tab } = await signedIn(context, 9);

      github.state.unread = 8;
      await sleep(2100);
      await session.control.bringToFront();
      await session.waitBadge((badge) => badge.text === '8', { timeout: 4000 });
      context.step('switched away from the notifications tab: badge went 9 to 8 with no poll');

      github.state.unread = 6;
      await sleep(2100);
      await tab.bringToFront();
      await sleep(300);
      await tab.goto('https://github.com/example-org/widgets/pull/101');
      await session.waitBadge((badge) => badge.text === '6', { timeout: 4000 });
      context.step('opened a thread from the notifications tab: badge went 8 to 6');

      github.state.unread = 5;
      await sleep(2100);
      await tab.goBack();
      await session.waitBadge((badge) => badge.text === '5', { timeout: 4000 });
      context.step('back on the notifications page: badge went 6 to 5');

      github.state.unread = 2;
      await sleep(2100);
      await tab.close();
      await session.waitBadge((badge) => badge.text === '2', { timeout: 4000 });
      context.step('closed the notifications tab: badge went 5 to 2');

      github.state.unread = 1;
      const thread = await session.context.newPage();
      await thread.goto('https://github.com/example-org/widgets/issues/7');
      await session.waitBadge((badge) => badge.text === '1', { timeout: 5000 });
      context.step('opened an issue directly in a new tab: badge went 2 to 1');

      const asked = webRequests(github).length;
      await thread.goto('https://github.com/example-org/widgets');
      await thread.goto('https://github.com/example-org/widgets/pulls');
      await sleep(2500);
      assert.equal(webRequests(github).length, asked);
      context.step('other GitHub pages (repository, pull request list) cause no check');
    },
  },

  {
    name: 'polls by alarm and survives a stopped worker',
    async run(context) {
      const { github } = context;
      const { session, tab } = await signedIn(context, 10);
      await session.control.bringToFront();
      await sleep(2500);

      const alarm = await session.control.evaluate(() => chrome.alarms.get('poll'));
      assert.equal(alarm.periodInMinutes, 1);
      await session.stopWorker();
      assert.equal(session.workerStatus(), 'stopped');
      assert.equal((await session.badge()).text, '10');
      context.step('worker stopped: badge still shows 10');

      github.state.unread = 11;
      const before = webRequests(github).length;
      const started = Date.now();
      const badge = await session.waitBadge((value) => value.text === '11', { timeout: 75_000, interval: 500 });
      const waited = ((Date.now() - started) / 1000).toFixed(0);
      assert.ok(webRequests(github).length > before);
      assert.equal(badge.state.failures, 0);
      context.step(`alarm woke the stopped worker after ${waited}s and the badge went 10 to 11 with no other trigger`);

      await session.stopWorker();
      github.state.unread = 12;
      await sleep(2100);
      await tab.close();
      await session.waitBadge((value) => value.text === '12', { timeout: 5000 });
      context.step('worker stopped again, then the notifications tab was closed: the tab list kept in session storage woke it and the badge went to 12');

      const gap = webRequests(github).slice(-6).map((request) => request.at);
      assert.ok(gap.length >= 2);
    },
  },

  {
    name: 'browser restart',
    async run(context) {
      const { github } = context;
      const { session } = await signedIn(context, 20);
      assert.equal((await session.badge()).text, '20');
      await session.close();
      context.sessions.length = 0;

      github.state.unread = 21;
      const before = webRequests(github).length;
      const restarted = await context.open();
      const badge = await restarted.waitBadge((value) => value.text === '21', { timeout: 15_000 });
      assert.equal(badge.status, 'ok');
      assert.ok(webRequests(github).length > before);
      assert.equal((await restarted.control.evaluate(() => chrome.alarms.get('poll'))).periodInMinutes, 1);
      context.step('browser closed at 20 and started again: badge shows the new count 21 without any click');
    },
  },

  {
    name: 'offline and back',
    async run(context) {
      const { github } = context;
      const { session, tab } = await signedIn(context, 14);
      await tab.close();
      await sleep(2100);

      await github.goOffline();
      await session.checkNow();
      let badge = await session.badge();
      assert.deepEqual([badge.status, badge.state.failures, badge.text, badge.color], ['offline', 1, '14', BLUE]);
      context.step('first failed check: count 14 stays (one blip does not flicker the badge)');

      await sleep(2100);
      await session.checkNow();
      badge = await session.badge();
      assert.deepEqual([badge.status, badge.text, badge.color], ['offline', 'off', GREY]);
      assert.match(badge.title, /^Offline\. Cannot reach GitHub\. Last count: 14 at /);
      context.step('second failed check: badge "off" grey, tooltip keeps the last count');

      await session.stopWorker();
      github.state.unread = 15;
      await github.goOnline();
      const started = Date.now();
      badge = await session.waitBadge((value) => value.status === 'ok', { timeout: 75_000, interval: 500 });
      assert.equal(badge.text, '15');
      context.step(`back online: badge recovered to 15 by itself after ${((Date.now() - started) / 1000).toFixed(0)}s (worker was stopped)`);
    },
  },

  {
    name: 'quick retry after one failed check',
    async run(context) {
      const { github } = context;
      const { session, tab } = await signedIn(context, 30);
      await tab.close();
      await sleep(2100);

      await github.goOffline();
      await session.checkNow();
      assert.equal((await session.badge()).state.failures, 1);
      github.state.unread = 31;
      await github.goOnline();
      const started = Date.now();
      await session.waitBadge((value) => value.text === '31', { timeout: 45_000, interval: 500 });
      const waited = (Date.now() - started) / 1000;
      assert.ok(waited < 40, `retry took ${waited}s`);
      context.step(`one failed check: retried by itself after ${waited.toFixed(0)}s and showed 31`);
    },
  },

  {
    name: 'rate limited and server errors',
    async run(context) {
      const { github } = context;
      const { session, tab } = await signedIn(context, 16);
      await sleep(2100);

      github.state.web = 'rateLimited';
      github.state.retryAfter = 600;
      await session.checkNow();
      let badge = await session.badge();
      assert.deepEqual([badge.status, badge.text, badge.color], ['rateLimited', '?', GREY]);
      assert.match(badge.title, /^GitHub asked to slow down\. Next check at .+\. Last count: 16 at /);
      const wait = badge.state.nextCheckAt - badge.state.checkedAt;
      assert.ok(wait > 590_000 && wait <= 600_000, `wait ${wait}`);
      context.step('HTTP 429 with Retry-After 600: badge "?", next check 10 minutes later');

      const asked = webRequests(github).filter((request) => request.query !== '').length;
      await sleep(2100);
      await session.checkNow();
      await tab.reload();
      await session.control.bringToFront();
      await sleep(1500);
      await session.clickIcon(session.control);
      await sleep(1500);
      assert.equal(webRequests(github).filter((request) => request.query !== '').length, asked);
      context.step('while rate limited: manual check, tab reload, tab switch and icon click sent no request');

      github.state.web = 'normal';
      github.state.retryAfter = null;
      await session.control.evaluate(async () => {
        const { state } = await chrome.storage.local.get('state');
        await chrome.storage.local.set({ state: { ...state, nextCheckAt: Date.now() } });
      });
      await session.checkNow();
      assert.equal((await session.badge()).text, '16');
      context.step('once the wait is over the count is back');

      github.state.web = 'serverError';
      await sleep(2100);
      await session.checkNow();
      badge = await session.badge();
      assert.deepEqual([badge.status, badge.state.failures, badge.text], ['error', 1, '16']);
      const waits = [];
      for (let attempt = 2; attempt <= 4; attempt += 1) {
        await sleep(2100);
        await session.checkNow();
        badge = await session.badge();
        waits.push(Math.round((badge.state.nextCheckAt - badge.state.checkedAt) / 1000));
      }
      assert.deepEqual([badge.status, badge.text, badge.color], ['error', '?', GREY]);
      assert.match(badge.title, /^GitHub is not answering \(HTTP 503\)\. Next check at /);
      assert.deepEqual(waits, [60, 120, 240]);
      context.step('HTTP 503: first failure keeps the count, then "?" and the wait doubles: 60s, 120s, 240s');
    },
  },

  {
    name: 'optional token',
    async run(context) {
      const { github } = context;
      const { session, tab } = await signedIn(context, 5);
      await tab.close();
      const page = session.control;
      await page.bringToFront();
      await page.reload();
      await page.waitForSelector('#token-form:not([hidden])');
      await page.emulateMedia({ colorScheme: 'light' });
      await page.screenshot({ path: path.join(OUTPUT, `options-light-${context.browser.name}.png`) });
      await page.emulateMedia({ colorScheme: 'dark' });
      await page.screenshot({ path: path.join(OUTPUT, `options-dark-${context.browser.name}.png`) });
      assert.match(await page.textContent('#status'), /^5 unread GitHub notifications$/);
      assert.match(await page.textContent('#source'), /Read from your GitHub sign-in in this browser\./);

      await page.fill('#token', 'wrong-token');
      await page.click('#save');
      await page.waitForFunction(() => document.getElementById('message').textContent.startsWith('GitHub refused this token'));
      assert.equal(await session.storage('local', 'token'), undefined);
      context.step('a wrong token is refused with a clear message and is not saved');

      github.state.unread = 137;
      github.state.pollInterval = 120;
      await page.fill('#token', API_TOKEN);
      await page.click('#save');
      let badge = await session.waitBadge((value) => value.state?.via === 'api');
      assert.deepEqual([badge.text, badge.title], ['137', '137 unread GitHub notifications']);
      const request = apiRequests(github).at(-1);
      assert.deepEqual([request.authorized, request.hasCookies, request.query, request.ifModifiedSince], [true, false, '?per_page=1', null]);
      const wait = Math.round((badge.state.nextCheckAt - badge.state.checkedAt) / 1000);
      assert.ok(wait >= 118 && wait <= 120, `wait ${wait}`);
      assert.equal(await page.isVisible('#token-saved'), true);
      assert.equal(await page.inputValue('#token'), '');
      context.step('valid token: count 137 from the API (Link header), no cookies sent to the API, X-Poll-Interval 120 obeyed');

      for (const [unread, text] of [[0, ''], [1, '1']]) {
        github.state.unread = unread;
        await session.control.evaluate(async () => {
          const { state } = await chrome.storage.local.get('state');
          await chrome.storage.local.set({ state: { ...state, nextCheckAt: Date.now(), checkedAt: 0 } });
        });
        await session.checkNow();
        assert.equal((await session.badge()).text, text);
      }
      context.step('API counts 0 and 1 (no Link header) read right');

      const webBefore = webRequests(github).length;
      github.state.api = 'rateLimited';
      github.state.rateLimitReset = Math.ceil(Date.now() / 1000) + 900;
      await sleep(2100);
      await session.checkNow();
      badge = await session.badge();
      assert.deepEqual([badge.status, badge.text], ['rateLimited', '?']);
      const limited = Math.round((badge.state.nextCheckAt - badge.state.checkedAt) / 1000);
      assert.ok(limited > 880 && limited <= 900, `wait ${limited}`);
      const asked = apiRequests(github).length;
      await sleep(2100);
      await session.checkNow();
      assert.equal(apiRequests(github).length, asked);
      context.step('API rate limit (403, remaining 0): badge "?", waits until the reset time, no request before it');

      github.state.api = 'forbidden';
      await session.control.evaluate(async () => {
        const { state } = await chrome.storage.local.get('state');
        await chrome.storage.local.set({ state: { ...state, nextCheckAt: Date.now() } });
      });
      await session.checkNow();
      badge = await session.badge();
      assert.deepEqual([badge.status, badge.text, badge.color], ['tokenInvalid', '!', AMBER]);
      assert.match(badge.title, /^GitHub refused the access token \(HTTP 403\)/);
      context.step('token refused later: badge "!" amber, tooltip points to the options');
      assert.equal(webRequests(github).length, webBefore);

      github.state.api = 'normal';
      github.state.unread = 6;
      await page.click('#remove');
      badge = await session.waitBadge((value) => value.status === 'ok' && value.state.via === 'inbox');
      assert.equal(badge.text, '6');
      assert.equal(await session.storage('local', 'token'), undefined);
      assert.ok(webRequests(github).length > webBefore);
      context.step('token removed: count comes from the GitHub sign-in again');
    },
  },
];
