import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { COLORS, badgeFor } from '../extension/lib/badge.js';
import { INITIAL_STATE } from '../extension/lib/state.js';
import { chromiumPath } from './browser.mjs';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const output = path.join(root, 'test/e2e/output');
const now = Date.now();
const failed = { ...INITIAL_STATE, checkedAt: now, countAt: now - 600_000, failures: 3, nextCheckAt: now + 240_000 };
const counted = (count) => ({ ...INITIAL_STATE, status: 'ok', count, countAt: now, checkedAt: now });

const states = [
  ['Zero', counted(0)],
  ['One', counted(1)],
  ['Many', counted(37)],
  ['Hundreds', counted(137)],
  ['Thousands', counted(1234)],
  ['Huge', counted(12_345)],
  ['Signed out', { ...failed, status: 'signedOut' }],
  ['Offline', { ...failed, status: 'offline', count: 37 }],
  ['Site access off', { ...failed, status: 'noAccess' }],
  ['Unreadable', { ...failed, status: 'unreadable', reason: 'no-inbox-link' }],
  ['GitHub error', { ...failed, status: 'error', httpStatus: 503, count: 37 }],
  ['First check', INITIAL_STATE],
  ['Rate limited', { ...failed, status: 'rateLimited', count: 37 }],
];

const toolbars = [
  ['Light toolbar', '#ffffff', '#1f2328'],
  ['Grey toolbar', '#dfe1e5', '#1f2328'],
  ['Dark toolbar', '#202124', '#e8eaed'],
  ['Brave dark toolbar', '#3b3e4f', '#e8eaed'],
];

const icon = (size) =>
  `data:image/png;base64,${fs.readFileSync(path.join(root, `extension/icons/icon-${size}.png`)).toString('base64')}`;

function cell([name, state]) {
  const badge = badgeFor(state, now);
  const pill = badge.text
    ? `<span class="badge" style="background:${badge.color};color:${COLORS.text}">${badge.text}</span>`
    : '';
  return `<div class="cell"><div class="button"><img src="${icon(32)}" width="16" height="16">${pill}</div><div class="name">${name}</div><div class="tip">${badge.title}</div></div>`;
}

const bars = toolbars
  .map(
    ([name, background, color]) =>
      `<div class="bar" style="background:${background};color:${color}"><div class="label">${name}</div><div class="cells">${states.map(cell).join('')}</div></div>`,
  )
  .join('');
const sizes = [128, 48, 32, 16].map((size) => `<img src="${icon(size)}" width="${size}" height="${size}">`).join('');

const html = `<style>
  body{margin:0;font:11px system-ui}
  .bar{padding:14px 16px}
  .label{font-weight:600;margin-bottom:10px}
  .cells{display:flex;gap:10px}
  .cell{width:112px}
  .button{position:relative;width:28px;height:28px;display:flex;align-items:center;justify-content:center}
  .badge{position:absolute;right:-1px;bottom:1px;height:12px;min-width:8px;padding:0 3px;border-radius:3px;font:600 9.5px/12px system-ui;text-align:center;letter-spacing:-.2px}
  .name{margin-top:6px;font-weight:600}
  .tip{opacity:.7;font-size:10px;line-height:1.25;margin-top:2px}
  .sizes{display:flex;gap:24px;align-items:end;padding:16px}
</style>${bars}<div class="sizes" style="background:#ffffff">${sizes}</div><div class="sizes" style="background:#202124">${sizes}</div>`;

fs.mkdirSync(output, { recursive: true });
const browser = await chromium.launch({ executablePath: chromiumPath(), headless: true });
const page = await browser.newPage({ viewport: { width: 1760, height: 760 }, deviceScaleFactor: 2 });
await page.setContent(html);
await page.screenshot({ path: path.join(output, 'badges.png'), fullPage: true });
await browser.close();
console.log(path.join(output, 'badges.png'));
