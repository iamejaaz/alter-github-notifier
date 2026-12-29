import { checkApi } from './lib/api.js';
import { badgeFor, COLORS } from './lib/badge.js';
import { INITIAL_STATE, POLL_MS, gapMs, isDue, reduce } from './lib/state.js';
import { openLogin, openNotifications, tabActivated, tabRemoved, tabUpdated } from './lib/tabs.js';
import { checkWeb } from './lib/web.js';

const POLL_ALARM = 'poll';
const POLL_MINUTES = POLL_MS / 60_000;

let queue = Promise.resolve();
let forcedWaiting = false;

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

async function ensureAlarm() {
  if (!(await chrome.alarms.get(POLL_ALARM))) {
    await chrome.alarms.create(POLL_ALARM, { periodInMinutes: POLL_MINUTES });
  }
}

async function runCheck(forced, reset) {
  if (reset) await chrome.storage.local.set({ state: INITIAL_STATE });
  const state = await loadState();
  const due = isDue(state, Date.now(), forced);
  if (due && forced) await new Promise((resolve) => setTimeout(resolve, gapMs(state, Date.now())));
  if (forced) forcedWaiting = false;
  if (!due) return state;

  const startedAt = Date.now();
  const { token } = await chrome.storage.local.get('token');
  const result = token ? await checkApi(token) : await checkWeb();
  const next = reduce(state, result, startedAt, Date.now());
  await chrome.storage.local.set({ state: next });
  await render(next);
  await chrome.alarms.create(POLL_ALARM, { when: next.nextCheckAt, periodInMinutes: POLL_MINUTES });
  return next;
}

function check(forced, reset = false) {
  if (forced && forcedWaiting && !reset) return queue;
  if (forced) forcedWaiting = true;
  const run = queue.then(() => runCheck(forced, reset));
  queue = run.catch(() => {
    forcedWaiting = false;
  });
  return run;
}

async function start() {
  await ensureAlarm();
  await render(await loadState());
  await check(true);
}

chrome.runtime.onInstalled.addListener(start);
chrome.runtime.onStartup.addListener(start);

chrome.alarms.onAlarm.addListener(() => check(false));

chrome.action.onClicked.addListener(async (tab) => {
  const state = await loadState();
  await (state.status === 'signedOut' ? openLogin(tab) : openNotifications(tab));
  await check(true);
});

chrome.tabs.onUpdated.addListener(async (tabId, change, tab) => {
  if (await tabUpdated(tabId, change, tab)) await check(true);
});

chrome.tabs.onActivated.addListener(async (active) => {
  if (await tabActivated(active)) await check(true);
});

chrome.tabs.onRemoved.addListener(async (tabId) => {
  if (await tabRemoved(tabId)) await check(true);
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.token) check(true, true);
});

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (sender.id !== chrome.runtime.id || message?.type !== 'check') return false;
  check(true).then(respond, () => respond(null));
  return true;
});

ensureAlarm()
  .then(loadState)
  .then(render)
  .then(() => check(false));
