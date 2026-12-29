import { readNotificationsPage } from './page.js';

export const NOTIFICATIONS_URL = 'https://github.com/notifications';
export const LOGIN_URL = 'https://github.com/login?return_to=https%3A%2F%2Fgithub.com%2Fnotifications';
const UNREAD_URL = 'https://github.com/notifications?query=is%3Aunread';
const TIMEOUT_MS = 20_000;
const MAX_CHARS = 2_000_000;
const EARLY_STEP = 16_384;
const EARLY_LIMIT = 400_000;

function retryAfterMs(response) {
  const seconds = Number(response.headers.get('retry-after'));
  return Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : null;
}

async function readPage(response) {
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let html = '';
  let tried = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return readNotificationsPage(html + decoder.decode(), { complete: true });
    html += decoder.decode(value, { stream: true });
    let result = html.length > MAX_CHARS ? { kind: 'unreadable', reason: 'too-large' } : null;
    if (html.length - tried >= EARLY_STEP && html.length <= EARLY_LIMIT) {
      tried = html.length;
      const early = readNotificationsPage(html, { complete: false });
      if (early.kind === 'count') result = early;
    }
    if (result) {
      await reader.cancel().catch(() => {});
      return result;
    }
  }
}

export async function checkWeb() {
  try {
    const response = await fetch(UNREAD_URL, {
      credentials: 'include',
      redirect: 'manual',
      cache: 'no-store',
      headers: { Accept: 'text/html' },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (response.type === 'opaqueredirect' || (response.status >= 300 && response.status < 400)) {
      return { kind: 'signedOut' };
    }
    if (response.status === 429) return { kind: 'rateLimited', retryAfterMs: retryAfterMs(response) };
    if (!response.ok) return { kind: 'error', httpStatus: response.status };
    return await readPage(response);
  } catch {
    return { kind: 'offline' };
  }
}
