const API_URL = 'https://api.github.com/notifications?per_page=1';
const TIMEOUT_MS = 20_000;

function lastPage(link) {
  for (const part of (link ?? '').split(',')) {
    const match = /<[^>]*[?&]page=(\d+)[^>]*>\s*;\s*rel="last"/.exec(part);
    if (match) return Number(match[1]);
  }
  return null;
}

function retryAfterMs(response, now) {
  const seconds = Number(response.headers.get('retry-after'));
  if (Number.isFinite(seconds) && seconds > 0) return seconds * 1000;
  if (response.headers.get('x-ratelimit-remaining') === '0') {
    const reset = Number(response.headers.get('x-ratelimit-reset')) * 1000;
    if (Number.isFinite(reset) && reset > now) return reset - now;
  }
  return null;
}

function isRateLimited(response) {
  if (response.status === 429) return true;
  if (response.status !== 403) return false;
  return response.headers.has('retry-after') || response.headers.get('x-ratelimit-remaining') === '0';
}

export async function checkApi(token) {
  let response;
  try {
    response = await fetch(API_URL, {
      credentials: 'omit',
      cache: 'no-store',
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${token}`,
        'X-GitHub-Api-Version': '2022-11-28',
      },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    return { kind: 'offline' };
  }

  if (isRateLimited(response)) {
    return { kind: 'rateLimited', retryAfterMs: retryAfterMs(response, Date.now()) };
  }
  if (response.status === 401 || response.status === 403 || response.status === 404) {
    return { kind: 'tokenInvalid', httpStatus: response.status };
  }
  if (!response.ok) return { kind: 'error', httpStatus: response.status };

  const pollSeconds = Number(response.headers.get('x-poll-interval'));
  const pollMs = Number.isFinite(pollSeconds) && pollSeconds > 0 ? pollSeconds * 1000 : null;
  const pages = lastPage(response.headers.get('link'));
  if (pages !== null) return { kind: 'count', count: pages, atLeast: false, via: 'api', pollMs };

  let items;
  try {
    items = await response.json();
  } catch (error) {
    return error instanceof SyntaxError ? { kind: 'unreadable', reason: 'api-shape' } : { kind: 'offline' };
  }
  if (!Array.isArray(items)) return { kind: 'unreadable', reason: 'api-shape' };
  return { kind: 'count', count: items.length, atLeast: false, via: 'api', pollMs };
}
