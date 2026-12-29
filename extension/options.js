import { checkApi } from './lib/api.js';
import { badgeFor } from './lib/badge.js';
import { INITIAL_STATE } from './lib/state.js';

const $ = (id) => document.getElementById(id);

const SOURCES = {
  inbox: 'Read from your GitHub sign-in in this browser.',
  'select-all': 'Read from your GitHub sign-in in this browser (fallback marker).',
  empty: 'Read from your GitHub sign-in in this browser.',
  api: 'Read from the GitHub API with your token.',
};

function say(text, isError = false) {
  $('message').textContent = text;
  $('message').classList.toggle('error', isError);
}

function clock(time) {
  return new Date(time).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', second: '2-digit' });
}

async function show() {
  const { state, token } = await chrome.storage.local.get(['state', 'token']);
  const current = { ...INITIAL_STATE, ...state };
  $('status').textContent = badgeFor(current, Date.now()).title;
  const checked = current.checkedAt ? `Checked at ${clock(current.checkedAt)}.` : '';
  const source = current.status === 'ok' ? (SOURCES[current.via] ?? '') : '';
  const reason = current.reason ? `Reason: ${current.reason}.` : '';
  $('source').textContent = [checked, source, reason].filter(Boolean).join(' ');
  $('token-form').hidden = Boolean(token);
  $('token-saved').hidden = !token;
}

const FAILURES = {
  tokenInvalid: (result) =>
    `GitHub refused this token (HTTP ${result.httpStatus}). It must be a classic token with the notifications scope.`,
  offline: () => 'Cannot reach api.github.com. The token was not saved.',
  rateLimited: () => 'GitHub is rate limiting right now. The token was not saved, try again later.',
  error: (result) => `GitHub returned an error (HTTP ${result.httpStatus}). The token was not saved.`,
  unreadable: () => 'GitHub sent an answer that could not be read. The token was not saved.',
};

$('token-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const token = $('token').value.trim();
  if (!token) return;
  $('save').disabled = true;
  try {
    say('Checking the token');
    const result = await checkApi(token);
    if (result.kind !== 'count') {
      say(FAILURES[result.kind](result), true);
      return;
    }
    await chrome.storage.local.set({ token });
    $('token').value = '';
    say('Token saved.');
  } finally {
    $('save').disabled = false;
  }
});

$('remove').addEventListener('click', async () => {
  await chrome.storage.local.remove('token');
  say('Token removed.');
});

$('check').addEventListener('click', async () => {
  $('check').disabled = true;
  try {
    await chrome.runtime.sendMessage({ type: 'check' });
  } finally {
    $('check').disabled = false;
  }
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local') show();
});

show();
