import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { badgeFor } from '../../extension/lib/badge.js';
import { chromiumPath } from '../../tools/browser.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const EXTENSION = path.resolve(HERE, '../../extension');
const BRAVE = '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser';

export function browsers() {
  const wanted = (process.env.BROWSERS || 'chromium,brave').split(',');
  const found = [];
  const bundled = chromiumPath();
  if (wanted.includes('chromium') && bundled) found.push({ name: 'chromium', executablePath: bundled });
  const bravePath = process.env.BRAVE_PATH || BRAVE;
  if (wanted.includes('brave') && fs.existsSync(bravePath)) found.push({ name: 'brave', executablePath: bravePath });
  return found;
}

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export async function waitFor(read, accept, { timeout = 8000, interval = 100, what = 'condition' } = {}) {
  const deadline = Date.now() + timeout;
  let last;
  for (;;) {
    last = await read();
    if (accept(last)) return last;
    if (Date.now() > deadline) assert.fail(`timed out waiting for ${what}; last value: ${JSON.stringify(last)}`);
    await sleep(interval);
  }
}

export function newProfile() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'alter-ghn-test-'));
}

export function removeProfile(profile) {
  fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}

export async function open(browser, github, profile, { live = false } = {}) {
  const args = [
    '--headless=new',
    `--disable-extensions-except=${EXTENSION}`,
    `--load-extension=${EXTENSION}`,
    '--enable-unsafe-extension-debugging',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-search-engine-choice-screen',
  ];
  if (!live) {
    args.push(
      `--host-resolver-rules=MAP github.com 127.0.0.1:${github.port}, MAP * ~NOTFOUND, EXCLUDE 127.0.0.1`,
      '--ignore-certificate-errors',
    );
  }
  const context = await chromium.launchPersistentContext(profile, {
    executablePath: browser.executablePath,
    headless: false,
    args,
    viewport: { width: 900, height: 640 },
  });
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker', { timeout: 20_000 }));
  const id = new URL(worker.url()).host;
  const cdp = await context.browser().newBrowserCDPSession();

  const control = context.pages()[0] ?? (await context.newPage());
  await control.goto(`chrome-extension://${id}/manifest.json`);
  const workerCdp = await context.newCDPSession(control);
  let versions = [];
  workerCdp.on('ServiceWorker.workerVersionUpdated', (event) => {
    if (event.versions.length) versions = event.versions;
  });
  await workerCdp.send('ServiceWorker.enable');

  const session = {
    context,
    control,
    id,

    async badge() {
      const deadline = Date.now() + 1500;
      for (;;) {
        const shown = await control.evaluate(async () => {
          const { state } = await chrome.storage.local.get('state');
          const color = await chrome.action.getBadgeBackgroundColor({});
          return {
            text: await chrome.action.getBadgeText({}),
            title: await chrome.action.getTitle({}),
            color: '#' + color.slice(0, 3).map((part) => part.toString(16).padStart(2, '0')).join(''),
            status: state?.status ?? null,
            state: state ?? null,
          };
        });
        const drawn = !shown.state || shown.text === badgeFor(shown.state, Date.now()).text;
        if (drawn || Date.now() > deadline) return shown;
        await sleep(25);
      }
    },

    waitBadge(accept, options = {}) {
      return waitFor(() => session.badge(), accept, { what: 'badge', ...options });
    },

    async pollNow() {
      const before = (await session.badge()).state?.checkedAt ?? 0;
      await control.evaluate(async () => {
        const { state } = await chrome.storage.local.get('state');
        await chrome.storage.local.set({ state: { ...state, nextCheckAt: 0 } });
        await chrome.alarms.create('poll', { when: Date.now(), periodInMinutes: 1 });
      });
      await session.waitBadge((badge) => (badge.state?.checkedAt ?? 0) > before, { what: 'the poll' });
    },

    async siteAccess(hostAccess) {
      const settings = await context.newPage();
      await settings.goto('chrome://extensions/');
      await settings.evaluate(
        (config) => new Promise((resolve) => chrome.developerPrivate.updateExtensionConfiguration(config, resolve)),
        { extensionId: id, hostAccess },
      );
      await settings.close();
    },

    async storage(area, key) {
      return control.evaluate(async ([a, k]) => (await chrome.storage[a].get(k))[k], [area, key]);
    },

    async signIn() {
      const page = await context.newPage();
      await page.goto('https://github.com/login?return_to=https%3A%2F%2Fgithub.com%2Fnotifications');
      await page.fill('#login_field', 'octo-example');
      await page.fill('#password', 'not-a-real-password');
      await page.click('input[type=submit]');
      await page.waitForURL('https://github.com/notifications');
      return page;
    },

    async clickIcon(page) {
      const { targetInfos } = await cdp.send('Target.getTargets', { filter: [{ type: 'tab' }] });
      const url = page.url();
      const target = targetInfos.find((info) => info.url === url);
      assert.ok(target, `no tab target for ${url}`);
      await cdp.send('Extensions.triggerAction', { id, targetId: target.targetId });
    },

    tabs() {
      return context.pages().map((page) => page.url());
    },

    async stopWorker() {
      await workerCdp.send('ServiceWorker.stopAllWorkers');
      await waitFor(() => versions[0]?.runningStatus, (status) => status === 'stopped', { what: 'worker to stop' });
    },

    workerStatus() {
      return versions[0]?.runningStatus ?? null;
    },

    async close() {
      await context.close();
    },
  };
  return session;
}
