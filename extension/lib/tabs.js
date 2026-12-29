import { LOGIN_URL, NOTIFICATIONS_URL } from './web.js';

const NOTIFICATIONS_MATCH = 'https://github.com/notifications*';
const EMPTY = Object.freeze({ notifications: [], viewing: {}, login: null });

let cache = null;
let chain = Promise.resolve();

function serial(task) {
  const run = chain.then(task);
  chain = run.catch(() => {});
  return run;
}

async function tracked() {
  if (!cache) {
    const { tabs } = await chrome.storage.session.get('tabs');
    cache = { ...EMPTY, ...tabs };
  }
  return cache;
}

async function track(next) {
  cache = next;
  await chrome.storage.session.set({ tabs: next });
}

function without(viewing, tabId) {
  return Object.fromEntries(Object.entries(viewing).filter(([, id]) => id !== tabId));
}

export function isNotificationsUrl(url) {
  if (!url) return false;
  try {
    const { origin, pathname } = new URL(url);
    return origin === 'https://github.com' && (pathname === '/notifications' || pathname === '/notifications/');
  } catch {
    return false;
  }
}

async function focus(tab) {
  await chrome.tabs.update(tab.id, { active: true });
  await chrome.windows.update(tab.windowId, { focused: true });
}

export async function openNotifications(clickedTab) {
  const open = (await chrome.tabs.query({ url: NOTIFICATIONS_MATCH })).filter((tab) => isNotificationsUrl(tab.url));
  const target =
    open.find((tab) => tab.id === clickedTab?.id) ??
    open.find((tab) => tab.windowId === clickedTab?.windowId) ??
    open.sort((a, b) => (b.lastAccessed ?? 0) - (a.lastAccessed ?? 0))[0];
  const focused = target ? await focus(target).then(() => true, () => false) : false;
  if (focused) {
    await chrome.tabs.reload(target.id).catch(() => {});
    return;
  }
  await chrome.tabs.create({ url: NOTIFICATIONS_URL });
}

export function openLogin() {
  return serial(async () => {
    const state = await tracked();
    if (state.login) {
      try {
        await focus(await chrome.tabs.get(state.login.id));
        return;
      } catch {
        await track({ ...state, login: null });
      }
    }
    const tab = await chrome.tabs.create({ url: LOGIN_URL });
    await track({ ...(await tracked()), login: { id: tab.id, loaded: false } });
  });
}

export function tabUpdated(tabId, change, tab) {
  return serial(async () => {
    const state = await tracked();
    const wasNotifications = state.notifications.includes(tabId);
    const isLogin = state.login?.id === tabId;
  
    if (isNotificationsUrl(tab.url)) {
      const viewing = tab.active ? { ...state.viewing, [tab.windowId]: tabId } : state.viewing;
      if (!wasNotifications || isLogin || viewing !== state.viewing) {
        await track({
          notifications: wasNotifications ? state.notifications : [...state.notifications, tabId],
          viewing,
          login: isLogin ? null : state.login,
        });
      }
      return change.status === 'complete' || (change.url !== undefined && tab.status === 'complete');
    }
  
    if (wasNotifications) {
      if (change.status !== 'complete') return false;
      await track({
        ...state,
        notifications: state.notifications.filter((id) => id !== tabId),
        viewing: without(state.viewing, tabId),
      });
      return true;
    }
  
    if (isLogin) {
      if (change.status === 'complete' && !state.login.loaded) {
        await track({ ...state, login: { id: tabId, loaded: true } });
      } else if (change.status === 'loading' && state.login.loaded) {
        await track({ ...state, login: null });
      }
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
    const wasNotifications = state.notifications.includes(tabId);
    if (!wasNotifications && state.login?.id !== tabId) return false;
    await track({
      notifications: state.notifications.filter((id) => id !== tabId),
      viewing: without(state.viewing, tabId),
      login: state.login?.id === tabId ? null : state.login,
    });
    return wasNotifications;
  });
}
