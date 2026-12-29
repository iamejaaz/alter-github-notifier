import assert from 'node:assert/strict';
import { sleep, waitFor } from './harness.mjs';

const BLUE = '#0969da';
const AMBER = '#9a6700';
const GREY = '#6e7781';
const NOTIFICATIONS = 'https://github.com/notifications';
const LOGIN = 'https://github.com/login?return_to=https%3A%2F%2Fgithub.com%2Fnotifications';

const count = (pages, url) => pages.filter((page) => page === url).length;
const checks = (github) => github.requests.filter((request) => request.query !== '');

function inFront(session) {
  return session.control.evaluate(async () => {
    const tabs = await chrome.tabs.query({});
    return tabs.find((tab) => tab.url?.startsWith('https://github.com/notifications'))?.active ?? null;
  });
}

async function clickFromBackground(session, page) {
  await session.control.bringToFront();
  await waitFor(() => inFront(session), (active) => active === false, { what: 'the notifications tab to be in the background' });
  await session.clickIcon(page);
  await waitFor(() => inFront(session), (active) => active === true, { what: 'the click to bring the notifications tab to the front' });
}

async function settle(page) {
  await sleep(600);
  await page.waitForLoadState('load');
}

async function closeTab(github, tab) {
  const asked = checks(github).length;
  await tab.close();
  await waitFor(() => checks(github).length, (value) => value > asked, { what: 'the check after the tab closed' });
  await sleep(2100);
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
  await session.pollNow();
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
      assert.equal(github.requests.at(-1).signedIn, false);
      await sleep(3000);
      assert.equal(github.requests.filter((request) => request.query !== '').length, 1);
      context.step('fresh install, signed out: one request, badge "!" amber, tooltip says click to sign in');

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
      assert.equal(github.requests.at(-1).signedIn, true);
      context.step('after sign-in the badge shows 7 with no other action (Lax and Strict cookies reached the fake server)');

      await expectCount(session, github, 0, { text: '', title: 'No unread GitHub notifications' });
      context.step('zero: no badge');
      await expectCount(session, github, 1, { text: '1', title: '1 unread GitHub notification' });
      await expectCount(session, github, 137, { text: '137', title: '137 unread GitHub notifications' });
      const last = github.requests.at(-1);
      assert.ok(last.sentBytes < last.pageBytes / 4, `read ${last.sentBytes} of ${last.pageBytes} bytes`);
      context.step(`137 (more than one page of 25): exact count, read stopped after ${last.sentBytes} of ${last.pageBytes} bytes`);
      await expectCount(session, github, 1234, { text: '1234', title: '1,234 unread GitHub notifications' });
      await expectCount(session, github, 12345, { text: '12k+', title: '12,345 unread GitHub notifications' });
      context.step('large counts: 1234 and 12k+, exact number in the tooltip');

      github.state.label = '5,000+';
      await expectCount(session, github, 5000, { text: '5k+', title: 'More than 5,000 unread GitHub notifications' });
      github.state.label = undefined;

      github.state.web = 'selectAllOnly';
      await expectCount(session, github, 12, { text: '12', title: '12 unread GitHub notifications' });
      context.step('sidebar counter missing: count read from the second marker');

      for (const [mode, reason] of [['changed', 'no-inbox-link'], ['noTotals', 'no-total']]) {
        github.state.web = mode;
        await sleep(2100);
        await session.pollNow();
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
      await Promise.all([session.clickIcon(session.control), session.clickIcon(session.control)]);
      await waitFor(() => session.tabs(), (tabs) => count(tabs, NOTIFICATIONS) >= 1, { what: 'notifications tab' });
      await sleep(1500);
      assert.equal(count(session.tabs(), NOTIFICATIONS), 1);
      context.step('no notifications tab open: a double click opens https://github.com/notifications once');

      const opened = session.context.pages().find((page) => page.url() === NOTIFICATIONS);
      const loads = github.requests.filter((request) => request.query === '').length;
      const total = session.tabs().length;
      await clickFromBackground(session, session.control);
      await waitFor(() => github.requests.filter((request) => request.query === '').length, (value) => value === loads + 1, { what: 'tab reload' });
      assert.equal(session.tabs().length, total);
      await settle(opened);
      context.step('notifications tab already open in the background: click focuses and reloads it, no new tab');

      await opened.goto(`${NOTIFICATIONS}?query=is%3Aunread`);
      await clickFromBackground(session, session.control);
      assert.equal(session.tabs().length, total);
      await settle(opened);
      assert.equal(opened.url(), `${NOTIFICATIONS}?query=is%3Aunread`);
      context.step('a filtered notifications tab counts as open and keeps its filter');

      const windowOpened = session.context.waitForEvent('page');
      await session.control.evaluate(() => chrome.windows.create({ url: `${chrome.runtime.getURL('manifest.json')}#second`, type: 'normal' }));
      const secondWindow = await windowOpened;
      await secondWindow.waitForLoadState('load');
      const before = session.tabs().length;
      await clickFromBackground(session, secondWindow);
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
      await session.waitBadge((badge) => badge.text === '8', { timeout: 8000 });
      context.step('switched away from the notifications tab: badge went 9 to 8 with no poll');

      github.state.unread = 6;
      await sleep(2100);
      await tab.bringToFront();
      await sleep(300);
      await tab.goto('https://github.com/example-org/widgets/pull/101');
      await session.waitBadge((badge) => badge.text === '6', { timeout: 8000 });
      context.step('opened a thread from the notifications tab: badge went 8 to 6');

      github.state.unread = 5;
      await sleep(2100);
      await tab.goBack();
      await session.waitBadge((badge) => badge.text === '5', { timeout: 8000 });
      context.step('back on the notifications page: badge went 6 to 5');

      github.state.unread = 4;
      await sleep(2100);
      const moved = Date.now();
      await tab.evaluate(() => history.pushState({}, '', '/example-org/widgets/pull/102'));
      await session.waitBadge((badge) => badge.text === '4', { timeout: 8000 });
      const waited = checks(github).at(-1).at - moved;
      assert.ok(waited >= 1900, `asked ${waited} ms after the move`);
      context.step(`moved to a thread inside the page: the check gave GitHub ${waited} ms before asking, then the badge went 5 to 4`);
      await tab.goto(NOTIFICATIONS);
      await sleep(2600);

      github.state.unread = 2;
      await sleep(2100);
      await tab.close();
      await session.waitBadge((badge) => badge.text === '2', { timeout: 8000 });
      context.step('closed the notifications tab: badge went 5 to 2');

      const asked = github.requests.length;
      const other = await session.context.newPage();
      await other.goto('https://github.com/example-org/widgets');
      await other.goto('https://github.com/example-org/widgets/issues/7');
      await session.control.bringToFront();
      await sleep(3000);
      assert.equal(github.requests.length, asked);
      context.step('other GitHub pages (repository, issue) and switching between them cause no check');

      const inbox = await session.context.newPage();
      await inbox.goto('https://github.com/notifications');
      await sleep(2100);
      await session.control.evaluate(() => chrome.storage.session.remove('tabs'));
      await session.stopWorker();
      await session.pollNow();
      github.state.unread = 1;
      await sleep(2100);
      await inbox.close();
      await session.waitBadge((badge) => badge.text === '1', { timeout: 8000 });
      context.step('a notifications tab that was already open when the extension started: closing it updates the badge');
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
      const before = github.requests.length;
      const started = Date.now();
      const badge = await session.waitBadge((value) => value.text === '11', { timeout: 75_000, interval: 500 });
      const waited = ((Date.now() - started) / 1000).toFixed(0);
      assert.ok(github.requests.length > before);
      assert.equal(badge.state.failures, 0);
      context.step(`alarm woke the stopped worker after ${waited}s and the badge went 10 to 11 with no other trigger`);

      await session.stopWorker();
      github.state.unread = 12;
      await sleep(2100);
      await tab.close();
      await session.waitBadge((value) => value.text === '12', { timeout: 8000 });
      context.step('worker stopped again, then the notifications tab was closed: the tab list kept in session storage woke it and the badge went to 12');

      const inbox = await session.context.newPage();
      const checkedAt = (await session.badge()).state.checkedAt;
      await inbox.goto(NOTIFICATIONS);
      await session.waitBadge((value) => value.state.checkedAt > checkedAt, { timeout: 8000 });
      await session.pollNow();

      const times = checks(github).map((request) => request.at);
      const closest = Math.min(...times.slice(1).map((at, index) => at - times[index]));
      assert.ok(closest >= 1900, `two requests ${closest} ms apart`);
      context.step(`requests to GitHub were never less than 2 s apart, also for a poll right after a tab check (closest: ${closest} ms)`);
    },
  },

  {
    name: 'browser restart',
    async run(context) {
      const { github } = context;
      const { session, tab } = await signedIn(context, 20);
      assert.equal((await session.badge()).text, '20');
      await closeTab(github, tab);
      await session.close();
      context.sessions.length = 0;

      github.state.unread = 21;
      const before = github.requests.length;
      const restarted = await context.open();
      const badge = await restarted.waitBadge((value) => value.text === '21', { timeout: 15_000 });
      assert.equal(badge.status, 'ok');
      await sleep(3000);
      const since = github.requests.slice(before).filter((request) => request.query !== '');
      assert.equal(since.length, 1, JSON.stringify(since));
      assert.equal((await restarted.control.evaluate(() => chrome.alarms.get('poll'))).periodInMinutes, 1);
      context.step('browser closed at 20 and started again: one request, badge shows the new count 21 without any click');
    },
  },

  {
    name: 'offline and back',
    async run(context) {
      const { github } = context;
      const { session, tab } = await signedIn(context, 14);
      await closeTab(github, tab);

      await github.goOffline();
      await session.pollNow();
      let badge = await session.badge();
      assert.deepEqual([badge.status, badge.state.failures, badge.text, badge.color], ['offline', 1, '14', BLUE]);
      context.step('first failed check: count 14 stays (one blip does not flicker the badge)');

      await sleep(2100);
      await session.pollNow();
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
      await closeTab(github, tab);

      await github.goOffline();
      await session.pollNow();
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
      await session.pollNow();
      let badge = await session.badge();
      assert.deepEqual([badge.status, badge.text, badge.color], ['rateLimited', '?', GREY]);
      assert.match(badge.title, /^GitHub asked to slow down\. Next check at .+\. Last count: 16 at /);
      const wait = badge.state.nextCheckAt - badge.state.checkedAt;
      assert.ok(wait > 590_000 && wait <= 600_000, `wait ${wait}`);
      context.step('HTTP 429 with Retry-After 600: badge "?", next check 10 minutes later');

      const asked = github.requests.filter((request) => request.query !== '').length;
      await sleep(2100);
      await tab.reload();
      await session.control.bringToFront();
      await sleep(3000);
      await session.clickIcon(session.control);
      await settle(tab);
      await sleep(3000);
      assert.equal(github.requests.filter((request) => request.query !== '').length, asked);
      context.step('while rate limited: tab reload, tab switch and icon click sent no request');

      github.state.web = 'normal';
      github.state.retryAfter = null;
      await session.pollNow();
      assert.equal((await session.badge()).text, '16');
      context.step('once the wait is over the count is back');

      github.state.web = 'serverError';
      await sleep(2100);
      await session.pollNow();
      badge = await session.badge();
      assert.deepEqual([badge.status, badge.state.failures, badge.text], ['error', 1, '16']);
      const waits = [];
      for (let attempt = 2; attempt <= 4; attempt += 1) {
        await sleep(2100);
        await session.pollNow();
        badge = await session.badge();
        waits.push(Math.round((badge.state.nextCheckAt - badge.state.checkedAt) / 1000));
      }
      assert.deepEqual([badge.status, badge.text, badge.color], ['error', '?', GREY]);
      assert.match(badge.title, /^GitHub returned an error \(HTTP 503\)\. Next check at /);
      assert.deepEqual(waits, [60, 120, 240]);
      context.step('HTTP 503: first failure keeps the count, then "?" and the wait doubles: 60s, 120s, 240s');

      const sent = github.requests.filter((request) => request.query !== '').length;
      for (let reload = 0; reload < 3; reload += 1) {
        await tab.reload();
        await settle(tab);
      }
      await session.control.bringToFront();
      await sleep(3000);
      const after = await session.badge();
      assert.equal(github.requests.filter((request) => request.query !== '').length, sent);
      assert.deepEqual([after.state.failures, after.state.nextCheckAt], [badge.state.failures, badge.state.nextCheckAt]);
      context.step('while GitHub fails: reloading and leaving the notifications tab sent no extra request and did not move the next check');

      github.state.web = 'rateLimited';
      github.state.retryAfter = 600;
      await session.pollNow();
      const limited = checks(github).length;
      await session.close();
      context.sessions.length = 0;
      const restarted = await context.open();
      const drawn = await restarted.waitBadge((value) => value.text === '?', { timeout: 10_000 });
      assert.equal(drawn.status, 'rateLimited');
      await sleep(3000);
      assert.equal(checks(github).length, limited);
      context.step('browser restarted during a rate limit wait: badge "?" is drawn from the stored state, no request');
    },
  },

  {
    name: 'site access turned off and on again',
    async run(context) {
      const { github } = context;
      const { session, tab } = await signedIn(context, 5);
      await closeTab(github, tab);

      await session.siteAccess('ON_CLICK');
      const sent = github.requests.length;
      await session.pollNow();
      let badge = await session.badge();
      assert.deepEqual([badge.status, badge.text, badge.color], ['noAccess', '!', AMBER]);
      assert.match(badge.title, /^Site access to github\.com is turned off for this extension\. Click to open its details/);
      assert.equal(github.requests.length, sent);
      context.step('site access set to "on click": badge "!" amber with its own tooltip, no request sent, not shown as offline');

      await session.clickIcon(session.control);
      await waitFor(() => session.tabs(), (tabs) => tabs.some((url) => /^chrome:\/\/extensions\/?\?id=/.test(url)), { what: 'details tab' });
      assert.equal(count(session.tabs(), NOTIFICATIONS), 0);
      context.step('site access off: a click opens the details page of the extension, where it can be turned on');

      github.state.unread = 6;
      await session.siteAccess('ON_ALL_SITES');
      badge = await session.waitBadge((value) => value.status === 'ok', { timeout: 10_000 });
      assert.equal(badge.text, '6');
      context.step('site access allowed again: the count is back within seconds');
    },
  },

  {
    name: 'first check and a request that never answers',
    async run(context) {
      const { github } = context;
      github.state.web = 'hang';
      const session = await context.open();

      let badge = await session.waitBadge((value) => value.text === '\u2026' && value.color === GREY);
      assert.deepEqual([badge.status, badge.text, badge.color, badge.title], [null, '\u2026', GREY, 'Checking GitHub notifications']);
      context.step('fresh install, first check still running: badge "\u2026" grey, tooltip "Checking GitHub notifications"');

      badge = await session.waitBadge((value) => value.status !== null, { timeout: 40_000, interval: 500 });
      assert.deepEqual([badge.status, badge.text, badge.color, badge.title], ['offline', 'off', GREY, 'Offline. Cannot reach GitHub.']);
      const waited = badge.state.checkedAt - checks(github)[0].at;
      assert.ok(waited > 15_000 && waited < 35_000, `gave up after ${waited} ms`);
      context.step(`GitHub never answered: the request was given up after ${(waited / 1000).toFixed(0)}s and the badge shows "off", not zero`);
    },
  },
];
