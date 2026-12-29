const STOP_MARKER = 'notifications-list-item';
const EMPTY_MARKER = 'js-notifications-blankslate';
const HIDDEN = 'script|style|template|noscript|textarea';
const MAX_TAG = 8_000;
const MAX_INNER = 5_000;

function visible(html) {
  const opener = new RegExp(`<!--|<(${HIDDEN})\\b`, 'gi');
  let out = '';
  let from = 0;
  let match;
  while ((match = opener.exec(html))) {
    const closer = match[1] ? new RegExp(`</${match[1]}\\s*>`, 'gi') : /-->/g;
    closer.lastIndex = opener.lastIndex;
    out += html.slice(from, match.index);
    if (!closer.exec(html)) return out;
    from = opener.lastIndex = closer.lastIndex;
  }
  return out + html.slice(from);
}

function plain(html) {
  return html
    .replace(/<[^<>]*>/g, ' ')
    .replace(/&nbsp;|&#160;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function attr(tag, name) {
  const match = new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i').exec(tag);
  return match ? (match[1] ?? match[2]) : null;
}

function hasClass(html, name) {
  return new RegExp(`class\\s*=\\s*["'][^"']*\\b${name}\\b`).test(html);
}

function parseCount(raw) {
  const match = /^(\d[\d,]*)(\+?)$/.exec(raw);
  if (!match) return null;
  const count = Number(match[1].replace(/,/g, ''));
  return Number.isSafeInteger(count) ? { count, atLeast: match[2] === '+' } : null;
}

function isUnread(counter) {
  return counter !== null && (counter.count > 0 || counter.atLeast);
}

function* tags(html, names) {
  const open = new RegExp(`<(${names})\\b[^<>]{0,${MAX_TAG}}>`, 'gi');
  let match;
  while ((match = open.exec(html))) yield { name: match[1], tag: match[0], end: open.lastIndex };
}

function text(html, { name, end }) {
  const rest = html.slice(end, end + MAX_INNER);
  const close = new RegExp(`</${name}\\s*>`, 'i').exec(rest);
  return close ? plain(rest.slice(0, close.index)) : null;
}

function isInboxHref(href) {
  return href === '/notifications' || href === 'https://github.com/notifications';
}

function inboxLink(html) {
  const inbox = { found: false, counter: null, unreadCounter: false };
  for (const link of tags(html, 'a')) {
    if (!isInboxHref(attr(link.tag, 'href'))) continue;
    const label = text(html, link);
    if (label === null || !/^Inbox\b/.test(label)) continue;
    inbox.found = true;
    const rest = label.slice('Inbox'.length).trim();
    if (!rest) continue;
    inbox.counter = parseCount(rest);
    if (inbox.counter) return inbox;
    inbox.unreadCounter = true;
  }
  return inbox;
}

function selectAllCount(html) {
  for (const button of tags(html, 'button|a')) {
    if (!hasClass(button.tag, 'js-notifications-mark-all')) continue;
    const match = /^Select all ([\d,]+\+?) notifications?$/i.exec(text(html, button) ?? '');
    const total = match && parseCount(match[1]);
    if (total) return total;
  }
  return null;
}

function signedInUser(html) {
  for (const { tag } of tags(html, 'meta')) {
    if (attr(tag, 'name') === 'user-login') return (attr(tag, 'content') ?? '') !== '';
  }
  return null;
}

function isLoginPage(html) {
  return /<form\b[^<>]*\saction\s*=\s*["']\/session["']/i.test(html);
}

export function hasStopMarker(html, from = 0) {
  return html.indexOf(STOP_MARKER, Math.max(0, from - STOP_MARKER.length)) !== -1;
}

export function readNotificationsPage(html, { complete }) {
  const page = visible(html);
  const inbox = inboxLink(page);
  if (isUnread(inbox.counter)) return { kind: 'count', ...inbox.counter, via: 'inbox' };

  const selectAll = selectAllCount(page);
  if (isUnread(selectAll)) return { kind: 'count', ...selectAll, via: 'select-all' };

  const signedIn = signedInUser(page);
  if (signedIn === false || isLoginPage(page)) return { kind: 'signedOut' };

  if (!complete) return { kind: 'unreadable', reason: 'incomplete' };
  if (inbox.unreadCounter) return { kind: 'unreadable', reason: 'bad-counter' };
  if (html.includes(STOP_MARKER)) return { kind: 'unreadable', reason: 'no-total' };
  if (!inbox.found) return { kind: 'unreadable', reason: 'no-inbox-link' };
  if (!hasClass(page, EMPTY_MARKER)) return { kind: 'unreadable', reason: 'no-empty-list' };
  if (signedIn !== true || !/<\/html\s*>/i.test(html)) return { kind: 'unreadable', reason: 'not-confirmed' };
  return { kind: 'count', count: 0, atLeast: false, via: 'empty' };
}
