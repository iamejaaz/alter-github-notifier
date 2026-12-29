import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import https from 'node:https';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as pages from './pages.mjs';

const CERT_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'certs');
const SESSION = ['user_session', '__Host-user_session_same_site'];
export const API_TOKEN = 'test-token-not-real';

function certificate() {
  const key = path.join(CERT_DIR, 'key.pem');
  const cert = path.join(CERT_DIR, 'cert.pem');
  if (!fs.existsSync(key) || !fs.existsSync(cert)) {
    fs.mkdirSync(CERT_DIR, { recursive: true });
    execFileSync(
      'openssl',
      ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', key, '-out', cert, '-days', '3650', '-subj', '/CN=github.com', '-addext', 'subjectAltName=DNS:github.com,DNS:api.github.com'],
      { stdio: 'ignore' },
    );
  }
  return { key: fs.readFileSync(key), cert: fs.readFileSync(cert) };
}

function cookies(request) {
  return Object.fromEntries(
    (request.headers.cookie ?? '')
      .split(';')
      .map((part) => part.trim().split('='))
      .filter(([name]) => name),
  );
}

function sessionCookies(value, maxAge = 1_209_600) {
  const age = `; Max-Age=${maxAge}`;
  return [
    `user_session=${value}; Path=/; Secure; HttpOnly; SameSite=Lax${age}`,
    `__Host-user_session_same_site=${value}; Path=/; Secure; HttpOnly; SameSite=Strict${age}`,
    `logged_in=${value ? 'yes' : 'no'}; Domain=.github.com; Path=/; Secure; HttpOnly; SameSite=Lax${age}`,
  ];
}

export async function startFakeGitHub() {
  const state = {
    unread: 0,
    label: undefined,
    web: 'normal',
    retryAfter: null,
    padding: 30_000,
    api: 'normal',
    pollInterval: 60,
    rateLimitReset: null,
  };
  const requests = [];
  const sockets = new Set();
  let server = null;
  let port = 0;

  function send(response, status, headers, body = '') {
    response.writeHead(status, headers);
    response.end(body);
  }

  function html(response, body, status = 200, headers = {}) {
    send(response, status, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', ...headers }, body);
  }

  function web(request, response, url) {
    const jar = cookies(request);
    const signedIn = SESSION.every((name) => jar[name] === 'example-session');

    if (url.pathname === '/login') {
      if (signedIn) return send(response, 302, { location: url.searchParams.get('return_to') ?? 'https://github.com/' });
      return html(response, pages.loginPage(url.searchParams.get('return_to') ?? ''));
    }
    if (url.pathname === '/session' && request.method === 'POST') {
      let body = '';
      request.on('data', (chunk) => (body += chunk));
      request.on('end', () => {
        const returnTo = new URLSearchParams(body).get('return_to') || 'https://github.com/';
        send(response, 302, { location: returnTo, 'set-cookie': sessionCookies('example-session') });
      });
      return;
    }
    if (url.pathname === '/logout') {
      return send(response, 302, { location: 'https://github.com/login', 'set-cookie': sessionCookies('', 0) });
    }
    if (url.pathname !== '/notifications') {
      return html(response, pages.otherPage(`Page ${url.pathname}`), signedIn ? 200 : 404);
    }

    requests.push({ host: 'github.com', at: Date.now(), signedIn, query: url.search, mode: state.web });
    if (state.web === 'hang') return;
    if (state.web === 'rateLimited') {
      const headers = state.retryAfter === null ? {} : { 'retry-after': String(state.retryAfter) };
      return html(response, '<html><body><h1>Whoa there!</h1><p>You have exceeded a secondary rate limit.</p></body></html>', 429, headers);
    }
    if (state.web === 'serverError') return html(response, '<html><body><h1>Unicorn</h1></body></html>', 503);
    if (!signedIn) {
      const returnTo = encodeURIComponent(`https://github.com${url.pathname}${url.search}`);
      return send(response, 302, { location: `https://github.com/login?return_to=${returnTo}` });
    }
    if (state.web === 'changed') return html(response, pages.changedPage());
    if (state.web === 'noTotals') return html(response, pages.noTotalsPage(state.unread));
    if (state.web === 'selectAllOnly') return html(response, pages.inboxCounterMissingPage(state.unread));
    const page = pages.notificationsPage(state.unread, { label: state.label, padding: state.padding });
    const record = requests.at(-1);
    record.pageBytes = Buffer.byteLength(page);
    record.sentBytes = 0;
    response.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
    const chunks = page.match(/[\s\S]{1,16384}/g);
    const pump = () => {
      if (response.destroyed || chunks.length === 0) return response.end();
      const chunk = chunks.shift();
      record.sentBytes += Buffer.byteLength(chunk);
      response.write(chunk);
      setTimeout(pump, 2);
    };
    pump();
  }

  function api(request, response, url) {
    const authorized = request.headers.authorization === `Bearer ${API_TOKEN}`;
    requests.push({
      host: 'api.github.com',
      at: Date.now(),
      authorized,
      query: url.search,
      mode: state.api,
      hasCookies: Boolean(request.headers.cookie),
      ifModifiedSince: request.headers['if-modified-since'] ?? null,
    });
    const cors = {
      'access-control-allow-origin': '*',
      'access-control-expose-headers': 'ETag, Link, Location, Retry-After, X-RateLimit-Limit, X-RateLimit-Remaining, X-RateLimit-Used, X-RateLimit-Resource, X-RateLimit-Reset, X-Poll-Interval',
    };
    if (request.method === 'OPTIONS') {
      requests.pop();
      return send(response, 204, {
        ...cors,
        'access-control-allow-headers': 'Authorization, Content-Type, If-Match, If-Modified-Since, If-None-Match, Accept, X-GitHub-Api-Version',
        'access-control-allow-methods': 'GET, POST, PATCH, PUT, DELETE',
        'access-control-max-age': '86400',
      });
    }
    const json = (status, body, headers = {}) =>
      send(response, status, { 'content-type': 'application/json; charset=utf-8', ...cors, ...headers }, JSON.stringify(body));

    if (url.pathname !== '/notifications') return json(404, { message: 'Not Found' });
    if (state.api === 'serverError') return json(502, { message: 'Server Error' });
    if (state.api === 'rateLimited') {
      const reset = String(state.rateLimitReset ?? Math.ceil(Date.now() / 1000) + 120);
      return json(403, { message: 'API rate limit exceeded' }, { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': reset });
    }
    if (!authorized) return json(401, { message: 'Bad credentials' });
    if (state.api === 'forbidden') return json(403, { message: 'Resource not accessible by personal access token' });

    const headers = { 'x-poll-interval': String(state.pollInterval), 'last-modified': new Date().toUTCString() };
    if (state.unread > 1) {
      const base = 'https://api.github.com/notifications?per_page=1&page=';
      headers.link = `<${base}2>; rel="next", <${base}${state.unread}>; rel="last"`;
    }
    const items = state.unread === 0 ? [] : [{ id: '1', unread: true, subject: { title: 'Example thread', type: 'PullRequest' }, repository: { full_name: 'example-org/widgets' } }];
    return json(200, items, headers);
  }

  function handler(request, response) {
    const host = (request.headers.host ?? '').split(':')[0];
    const url = new URL(request.url, `https://${host}`);
    if (host === 'api.github.com') return api(request, response, url);
    return web(request, response, url);
  }

  async function listen() {
    server = https.createServer(certificate(), handler);
    server.on('connection', (socket) => {
      sockets.add(socket);
      socket.on('close', () => sockets.delete(socket));
    });
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(port, '127.0.0.1', resolve);
    });
    port = server.address().port;
  }

  async function stop() {
    if (!server) return;
    const closing = new Promise((resolve) => server.close(resolve));
    for (const socket of sockets) socket.destroy();
    await closing;
    server = null;
  }

  await listen();
  return {
    state,
    requests,
    get port() {
      return port;
    },
    goOffline: stop,
    goOnline: listen,
    close: stop,
  };
}
