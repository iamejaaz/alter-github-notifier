const STOP_MARKER = 'notifications-list-item';

function plain(html) {
  return html
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;|&#160;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function attr(tag, name) {
  const match = new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i').exec(tag);
  return match ? (match[1] ?? match[2]) : null;
}

function hasClass(tag, ...names) {
  const classes = (attr(tag, 'class') ?? '').split(/\s+/);
  return names.some((name) => classes.includes(name));
}

function parseCount(raw) {
  const match = /^(\d[\d,]*)(\+?)$/.exec(raw.replace(/\s+/g, ''));
  if (!match) return null;
  const count = Number(match[1].replace(/,/g, ''));
  return Number.isSafeInteger(count) ? { count, atLeast: match[2] === '+' } : null;
}

function* elements(html, tagNames) {
  const open = new RegExp(`<(${tagNames})\\b[^>]*>`, 'gi');
  let match;
  while ((match = open.exec(html))) {
    const close = new RegExp(`</${match[1]}\\s*>`, 'gi');
    close.lastIndex = open.lastIndex;
    const end = close.exec(html);
    yield { tag: match[0], inner: end ? html.slice(open.lastIndex, end.index) : null };
  }
}

function isInboxHref(href) {
  return href === '/notifications' || href === 'https://github.com/notifications';
}

function inboxLink(html) {
  for (const { tag, inner } of elements(html, 'a')) {
    if (!isInboxHref(attr(tag, 'href')) || inner === null) continue;
    if (!/^Inbox\b/.test(plain(inner))) continue;
    for (const counter of elements(inner, 'span')) {
      if (!hasClass(counter.tag, 'count', 'Counter') || counter.inner === null) continue;
      return { found: true, counter: parseCount(plain(counter.inner)), hasCounter: true };
    }
    return { found: true, counter: null, hasCounter: false };
  }
  return { found: false, counter: null, hasCounter: false };
}

function selectAllCount(html) {
  for (const { tag, inner } of elements(html, 'button|a')) {
    if (!hasClass(tag, 'js-notifications-mark-all') || inner === null) continue;
    const match = /^Select all ([\d,]+\+?) notifications?$/i.exec(plain(inner));
    return match ? parseCount(match[1]) : null;
  }
  return null;
}

function paginatorCount(html) {
  const open = /<[a-z]+\b[^>]*>/gi;
  let match;
  while ((match = open.exec(html))) {
    if (!hasClass(match[0], 'js-notifications-list-paginator-counts')) continue;
    const text = plain(html.slice(open.lastIndex, open.lastIndex + 600));
    const total = /^(?:[\d,]+\s*[-\u2013]\s*[\d,]+\s+)?of\s+([\d,]+\+?)(?!\S)/i.exec(text);
    return total ? parseCount(total[1]) : null;
  }
  return null;
}

function hasBlankSlate(html) {
  return /class\s*=\s*["'][^"']*\bjs-notifications-blankslate\b/.test(html);
}

function signedInUser(html) {
  for (const { tag } of elements(html, 'meta')) {
    if (attr(tag, 'name') === 'user-login') return (attr(tag, 'content') ?? '') !== '';
  }
  return null;
}

function hasListItems(html) {
  return new RegExp(`class\\s*=\\s*["'][^"']*\\b${STOP_MARKER}\\b`).test(html);
}

function isLoginPage(html) {
  return /<form\b[^>]*\saction\s*=\s*["']\/session["']/i.test(html);
}

export function hasStopMarker(html, from = 0) {
  return html.indexOf(STOP_MARKER, Math.max(0, from - STOP_MARKER.length)) !== -1;
}

export function readNotificationsPage(html, { complete }) {
  const inbox = inboxLink(html);
  if (inbox.counter) return { kind: 'count', ...inbox.counter, via: 'inbox' };

  const selectAll = selectAllCount(html);
  if (selectAll) return { kind: 'count', ...selectAll, via: 'select-all' };

  const paginator = paginatorCount(html);
  if (paginator) return { kind: 'count', ...paginator, via: 'paginator' };

  const signedIn = signedInUser(html);
  if (signedIn === false || isLoginPage(html)) return { kind: 'signedOut' };

  if (!complete) return { kind: 'unreadable', reason: 'incomplete' };
  if (inbox.hasCounter) return { kind: 'unreadable', reason: 'bad-counter' };
  if (hasListItems(html)) return { kind: 'unreadable', reason: 'no-total' };
  if (!inbox.found && !hasBlankSlate(html)) return { kind: 'unreadable', reason: 'no-inbox-link' };
  if (signedIn !== true || !/<\/html\s*>/i.test(html)) return { kind: 'unreadable', reason: 'not-confirmed' };
  return { kind: 'count', count: 0, atLeast: false, via: 'empty' };
}
