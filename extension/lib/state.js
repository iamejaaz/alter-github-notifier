export const POLL_MS = 60_000;
export const QUICK_RETRY_MS = 30_000;
export const MAX_BACKOFF_MS = 5 * 60_000;
export const MAX_WAIT_MS = 60 * 60_000;
export const MIN_GAP_MS = 2_000;
const EARLY_MS = 1_500;
const SLOW_RETRY = ['error', 'unreadable'];

export const INITIAL_STATE = Object.freeze({
  status: 'unknown',
  count: null,
  atLeast: false,
  countAt: 0,
  checkedAt: 0,
  failures: 0,
  nextCheckAt: 0,
  httpStatus: null,
  reason: null,
});

function clamp(value, low, high) {
  return Math.min(Math.max(value, low), high);
}

export function backoffMs(failures) {
  return Math.min(POLL_MS * 2 ** Math.max(0, failures - 1), MAX_BACKOFF_MS);
}

export function reduce(previous, result, startedAt, now, forced = false) {
  const base = { ...INITIAL_STATE, ...previous, checkedAt: now, httpStatus: null, reason: null };
  const streak = base.status === 'offline' && result.kind !== 'offline' ? Math.min(base.failures, 1) : base.failures;
  const again = forced && streak > 0;
  const failures = again ? Math.max(streak, 2) : streak + 1;
  const retryAt = (wait) => (again && base.nextCheckAt > now ? Math.min(base.nextCheckAt, now + wait) : now + wait);

  switch (result.kind) {
    case 'count':
      return {
        ...base,
        status: 'ok',
        count: result.count,
        atLeast: result.atLeast,
        countAt: now,
        failures: 0,
        nextCheckAt: startedAt + POLL_MS,
      };
    case 'signedOut':
    case 'noAccess':
      return { ...base, status: result.kind, count: null, failures: 0, nextCheckAt: startedAt + POLL_MS };
    case 'offline':
      return {
        ...base,
        status: 'offline',
        failures,
        nextCheckAt: retryAt(failures === 1 ? QUICK_RETRY_MS : POLL_MS),
      };
    case 'error':
      return {
        ...base,
        status: 'error',
        failures,
        httpStatus: result.httpStatus ?? null,
        nextCheckAt: retryAt(failures === 1 ? QUICK_RETRY_MS : backoffMs(failures - 1)),
      };
    case 'rateLimited':
      return {
        ...base,
        status: 'rateLimited',
        failures,
        nextCheckAt: now + clamp(result.retryAfterMs ?? backoffMs(failures), POLL_MS, MAX_WAIT_MS),
      };
    default:
      return {
        ...base,
        status: 'unreadable',
        count: null,
        failures,
        reason: result.reason ?? null,
        nextCheckAt: retryAt(backoffMs(failures)),
      };
  }
}

export function isDue(state, now, forced) {
  if (state.nextCheckAt - now > MAX_WAIT_MS || state.checkedAt - now > POLL_MS) return true;
  if (state.status === 'rateLimited') return now >= state.nextCheckAt;
  if (now + EARLY_MS >= state.nextCheckAt) return true;
  return forced && (!SLOW_RETRY.includes(state.status) || now - state.checkedAt >= QUICK_RETRY_MS);
}

export function gapMs(state, now) {
  return clamp(state.checkedAt + MIN_GAP_MS - now, 0, MIN_GAP_MS);
}

export function isGrace(state, now) {
  return (
    (state.status === 'offline' || state.status === 'error') &&
    state.failures < 2 &&
    state.count !== null &&
    now - state.countAt < 5 * POLL_MS
  );
}
