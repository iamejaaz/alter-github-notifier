import { badgeFor, COLORS } from './lib/badge.js';
import { INITIAL_STATE, MIN_GAP_MS, POLL_MS, gapMs, isDue, reduce } from './lib/state.js';
import { openDetails, openLogin, openNotifications, tabActivated, tabRemoved, tabUpdated, watchTabs } from './lib/tabs.js';
import { checkWeb } from './lib/web.js';

const POLL_ALARM = 'poll';
const POLL_MINUTES = POLL_MS / 60_000;
const WORKER_START = -1;
const GITHUB = { origins: ['https://github.com/*'] };
const OPEN = { signedOut: openLogin, noAccess: openDetails };

let queue = Promise.resolve();
let lastRequestAt = WORKER_START;
let settling;

function enqueue(task) {
  const run = queue.then(task);
  queue = run.catch(() => {});
  return run;
}

async function loadState() {
  const { state } = await chrome.storage.local.get('state');
  return { ...INITIAL_STATE, ...state };
}

async function render(state) {
  const badge = badgeFor(state, Date.now());
  await Promise.all([
    chrome.action.setBadgeText({ text: badge.text }),
    chrome.action.setBadgeBackgroundColor({ color: badge.color }),
    chrome.action.setBadgeTextColor({ color: COLORS.text }),
    chrome.action.setTitle({ title: badge.title }),
  ]);
}

async function wake() {
  if (!(await chrome.alarms.get(POLL_ALARM))) {
    await chrome.alarms.create(POLL_ALARM, { periodInMinutes: POLL_MINUTES });
  }
  await render(await loadState());
}

async function runCheck(freshSince) {
  const forced = freshSince !== undefined;
  if (forced && lastRequestAt > freshSince) return;
  const state = await loadState();
  if (!isDue(state, Date.now(), forced)) return;
  await new Promise((resolve) => setTimeout(resolve, gapMs(state, Date.now())));

  lastRequestAt = performance.now();
  const startedAt = Date.now();
  const result = (await chrome.permissions.contains(GITHUB)) ? await checkWeb() : { kind: 'noAccess' };
  const next = reduce(state, result, startedAt, Date.now(), forced);
  await chrome.storage.local.set({ state: next });
  await render(next);
  await chrome.alarms.create(POLL_ALARM, { when: next.nextCheckAt, periodInMinutes: POLL_MINUTES });
}

function check(freshSince) {
  return enqueue(() => runCheck(freshSince));
}

function checkSoon() {
  clearTimeout(settling);
  settling = setTimeout(() => check(performance.now()), MIN_GAP_MS);
}

function onTab(changed) {
  return async (...event) => {
    if (await changed(...event)) checkSoon();
  };
}

chrome.runtime.onInstalled.addListener(() => check(WORKER_START));
chrome.runtime.onStartup.addListener(() => check(WORKER_START));
chrome.alarms.onAlarm.addListener(() => check());
chrome.permissions.onAdded.addListener(() => check(performance.now()));

chrome.action.onClicked.addListener(async (tab) => {
  const { status } = await loadState();
  await (OPEN[status] ?? openNotifications)(tab);
});

chrome.tabs.onUpdated.addListener(onTab(tabUpdated));
chrome.tabs.onActivated.addListener(onTab(tabActivated));
chrome.tabs.onRemoved.addListener(onTab(tabRemoved));

watchTabs();
enqueue(wake);
check();
