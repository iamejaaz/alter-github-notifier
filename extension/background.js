import { badgeFor, COLORS } from './lib/badge.js';
import { INITIAL_STATE, POLL_MS, gapMs, isDue, reduce } from './lib/state.js';
import { openLogin, openNotifications, tabActivated, tabRemoved, tabUpdated, watchTabs } from './lib/tabs.js';
import { checkWeb } from './lib/web.js';

const POLL_ALARM = 'poll';
const POLL_MINUTES = POLL_MS / 60_000;
const WORKER_START = -1;
const GITHUB = { origins: ['https://github.com/*'] };

let queue = Promise.resolve();
let lastRequestAt = WORKER_START;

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
  if (forced) await new Promise((resolve) => setTimeout(resolve, gapMs(state, Date.now())));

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

function refresh(needed) {
  return needed ? check(performance.now()) : undefined;
}

chrome.runtime.onInstalled.addListener(() => check(WORKER_START));
chrome.runtime.onStartup.addListener(() => check(WORKER_START));
chrome.alarms.onAlarm.addListener(() => check());
chrome.permissions.onAdded.addListener(() => refresh(true));

chrome.action.onClicked.addListener(async (tab) => {
  const { status } = await loadState();
  await (status === 'signedOut' ? openLogin(tab) : openNotifications(tab));
});

chrome.tabs.onUpdated.addListener(async (tabId, change, tab) => refresh(await tabUpdated(tabId, change, tab)));
chrome.tabs.onActivated.addListener(async (active) => refresh(await tabActivated(active)));
chrome.tabs.onRemoved.addListener(async (tabId) => refresh(await tabRemoved(tabId)));

watchTabs();
enqueue(wake);
check();
