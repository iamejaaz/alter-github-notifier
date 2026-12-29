import { LOGIN_URL, NOTIFICATIONS_URL } from './web.js';

const NOTIFICATIONS_MATCH = 'https://github.com/notifications*';
const LOGIN_MATCH = 'https://github.com/login*';
const EMPTY = Object.freeze({ notifications: [], viewing: {} });

let cache = null;
let chain = Promise.resolve();

function serial(task) {
  const run = chain.then(task);
  chain = run.catch(() => {});
  return run;
}

async function openNow() {
  const open = (await chrome.tabs.query({ url: NOTIFICATIONS_MATCH })).filter((tab) => isNotificationsUrl(tab.url));
  const viewing = open.filter((tab) => tab.active).map((tab) => [tab.windowId, tab.id]);
  return { notifications: open.map((tab) => tab.id), viewing: Object.fromEntries(viewing) };
}

async function tracked() {
  if (!cache) {
    const { tabs } = await chrome.storage.session.get('tabs');
    if (tabs) cache = { ...EMPTY, ...tabs };
    else await track(await openNow());
  }
  return cache;
}

export function watchTabs() {
  return serial(tracked);
}

async function track(next) {
  cache = next;
  await chrome.storage.session.set({ tabs: next });
}

function without(viewing, tabId) {
  return Object.fromEntries(Object.entries(viewing).filter(([, id]) => id !== tabId));
}

function githubPath(url) {
  if (!url) return null;
  try {
    const { origin, pathname } = new URL(url);
    return origin === 'https://github.com' ? pathname.replace(/\/$/, '') : null;
  } catch {
    return null;
  }
}

export function isNotificationsUrl(url) {
  return githubPath(url) === '/notifications';
}

async function focusOne(tabs, clickedTab) {
  const target =
    tabs.find((tab) => tab.id === clickedTab?.id) ??
    tabs.find((tab) => tab.windowId === clickedTab?.windowId) ??
    tabs.sort((a, b) => (b.lastAccessed ?? 0) - (a.lastAccessed ?? 0))[0];
  if (!target) return null;
  try {
    await chrome.tabs.update(target.id, { active: true });
    await chrome.windows.update(target.windowId, { focused: true });
    return target;
  } catch {
    return null;
  }
}

export async function openNotifications(clickedTab) {
  const open = (await chrome.tabs.query({ url: NOTIFICATIONS_MATCH })).filter((tab) => isNotificationsUrl(tab.url));
  const target = await focusOne(open, clickedTab);
  if (target) await chrome.tabs.reload(target.id).catch(() => {});
  else await chrome.tabs.create({ url: NOTIFICATIONS_URL });
}

export async function openLogin(clickedTab) {
  const open = (await chrome.tabs.query({ url: LOGIN_MATCH })).filter((tab) => githubPath(tab.url) === '/login');
  if (!(await focusOne(open, clickedTab))) await chrome.tabs.create({ url: LOGIN_URL });
}

export function tabUpdated(tabId, change, tab) {
  return serial(async () => {
    const state = await tracked();
    const wasNotifications = state.notifications.includes(tabId);
    const settled = change.status === 'complete' || (change.url !== undefined && tab.status === 'complete');

    if (isNotificationsUrl(tab.url)) {
      const viewing = tab.active ? { ...state.viewing, [tab.windowId]: tabId } : state.viewing;
      if (!wasNotifications || viewing !== state.viewing) {
        await track({
          notifications: wasNotifications ? state.notifications : [...state.notifications, tabId],
          viewing,
        });
      }
      return settled;
    }

    if (wasNotifications) {
      if (!settled) return false;
      await track({
        notifications: state.notifications.filter((id) => id !== tabId),
        viewing: without(state.viewing, tabId),
      });
      return true;
    }

    return false;
  });
}

export function tabActivated({ tabId, windowId }) {
  return serial(async () => {
    const state = await tracked();
    const previous = state.viewing[windowId];
    if (state.notifications.includes(tabId)) {
      if (previous !== tabId) await track({ ...state, viewing: { ...state.viewing, [windowId]: tabId } });
      return false;
    }
    if (previous === undefined) return false;
    await track({ ...state, viewing: without(state.viewing, previous) });
    return true;
  });
}

export function tabRemoved(tabId) {
  return serial(async () => {
    const state = await tracked();
    if (!state.notifications.includes(tabId)) return false;
    await track({
      notifications: state.notifications.filter((id) => id !== tabId),
      viewing: without(state.viewing, tabId),
    });
    return true;
  });
}
