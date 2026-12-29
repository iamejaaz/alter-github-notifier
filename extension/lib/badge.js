import { isGrace } from './state.js';

export const COLORS = Object.freeze({
  count: '#0969da',
  attention: '#9a6700',
  muted: '#6e7781',
  text: '#ffffff',
});

function clock(time, now) {
  const today = new Date(time).toDateString() === new Date(now).toDateString();
  const day = today ? {} : { month: 'short', day: 'numeric' };
  return new Date(time).toLocaleString([], { ...day, hour: 'numeric', minute: '2-digit' });
}

function shortCount(count, atLeast) {
  if (count > 9999 || (atLeast && count > 999)) return `${Math.min(99, Math.floor(count / 1000))}k+`;
  return `${count}${atLeast ? '+' : ''}`;
}

function countSentence(count, atLeast) {
  if (count === 0 && !atLeast) return 'No unread GitHub notifications';
  const number = count.toLocaleString('en-US');
  if (atLeast) return `More than ${number} unread GitHub notifications`;
  return `${number} unread GitHub notification${count === 1 ? '' : 's'}`;
}

function lastKnown(state, at) {
  if (state.count === null) return '';
  const number = state.count.toLocaleString('en-US');
  return ` Last count: ${state.atLeast ? 'more than ' : ''}${number} at ${at(state.countAt)}.`;
}

export function badgeFor(state, now, formatTime = clock) {
  const at = (time) => formatTime(time, now);

  if (state.status === 'ok' || isGrace(state, now)) {
    return {
      text: state.count === 0 && !state.atLeast ? '' : shortCount(state.count, state.atLeast),
      color: COLORS.count,
      title: countSentence(state.count, state.atLeast),
    };
  }

  switch (state.status) {
    case 'unknown':
      return { text: '\u2026', color: COLORS.muted, title: 'Checking GitHub notifications' };
    case 'signedOut':
      return { text: '!', color: COLORS.attention, title: 'Signed out of GitHub. Click to sign in.' };
    case 'noAccess':
      return {
        text: '!',
        color: COLORS.attention,
        title: 'Site access to github.com is turned off for this extension. Click to open its details and turn it on.',
      };
    case 'offline':
      return {
        text: 'off',
        color: COLORS.muted,
        title: `Offline. Cannot reach GitHub.${lastKnown(state, at)}`,
      };
    case 'rateLimited':
      return {
        text: '?',
        color: COLORS.muted,
        title: `GitHub asked to slow down. Next check at ${at(state.nextCheckAt)}.${lastKnown(state, at)}`,
      };
    case 'error':
      return {
        text: '?',
        color: COLORS.muted,
        title: `GitHub returned an error${state.httpStatus ? ` (HTTP ${state.httpStatus})` : ''}. Next check at ${at(state.nextCheckAt)}.${lastKnown(state, at)}`,
      };
    default:
      return {
        text: '?',
        color: COLORS.muted,
        title: `Cannot read the count from GitHub${state.reason ? ` (${state.reason})` : ''}. Its page may have changed. Click to open your notifications.`,
      };
  }
}
