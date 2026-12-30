import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { COLORS, badgeFor } from '../extension/lib/badge.js';
import { INITIAL_STATE } from '../extension/lib/state.js';
import { chromiumPath } from './browser.mjs';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const output = path.join(root, 'store');
const now = Date.now();
const counted = (count) => ({ ...INITIAL_STATE, status: 'ok', count, countAt: now, checkedAt: now });
const failed = (status) => ({ ...INITIAL_STATE, status, checkedAt: now, failures: 3, nextCheckAt: now + 240_000 });
const icon = `data:image/png;base64,${fs.readFileSync(path.join(root, 'extension/icons/icon-128.png')).toString('base64')}`;
const svg = fs.readFileSync(path.join(root, 'assets/icon.svg'), 'utf8');

function button(state, size) {
  const badge = badgeFor(state, now);
  const pill = badge.text
    ? `<span class="pill" style="background:${badge.color};color:${COLORS.text}">${badge.text}</span>`
    : '';
  return `<span class="button" style="--s:${size}px"><img src="${icon}">${pill}</span>`;
}

function browser(state, tabs, body = '') {
  const strip = tabs
    .map(([title, active]) => `<div class="tab${active ? ' active' : ''}"><i></i>${title}</div>`)
    .join('');
  return `<div class="window">
    <div class="strip"><b></b><b></b><b></b>${strip}</div>
    <div class="bar"><div class="address">${tabs.find(([, active]) => active)[2]}</div>${button(state, 36)}<u></u></div>
    <div class="page">${body}</div>
  </div>`;
}

const rows = (count) =>
  Array.from({ length: count }, (_, index) => `<div class="row"><i></i><s style="width:${[46, 62, 38, 54, 44][index % 5]}%"></s></div>`).join('');

const css = `
  *{box-sizing:border-box}
  body{margin:0;font-family:system-ui,-apple-system,'Segoe UI',sans-serif;color:#f4f4f8;overflow:hidden;
    background:radial-gradient(1100px 620px at 88% -12%,rgba(116,119,255,.42),transparent 62%),radial-gradient(900px 520px at -8% 112%,rgba(163,171,255,.2),transparent 60%),#111118}
  .shot{position:relative;width:1280px;height:800px;padding:70px 88px}
  .shot.middle{display:flex;flex-direction:column;justify-content:center;padding-bottom:96px}
  h1{margin:0;font-size:56px;line-height:1.08;font-weight:700;letter-spacing:-1.2px}
  .sub{margin:20px 0 0;font-size:30px;line-height:1.35;color:#bdbfd6;max-width:900px}
  .button{position:relative;display:inline-flex;align-items:center;justify-content:center;width:calc(var(--s)*1.5);height:calc(var(--s)*1.5);flex:none}
  .button img{width:var(--s);height:var(--s);display:block}
  .pill{position:absolute;right:calc(var(--s)*-.08);bottom:calc(var(--s)*.02);height:calc(var(--s)*.62);min-width:calc(var(--s)*.5);padding:0 calc(var(--s)*.16);
    border-radius:calc(var(--s)*.16);font-weight:700;font-size:calc(var(--s)*.5);line-height:calc(var(--s)*.62);text-align:center;letter-spacing:-.2px}
  .window{position:absolute;left:88px;right:88px;top:330px;height:560px;border-radius:18px;background:#fff;box-shadow:0 34px 90px rgba(0,0,0,.55);overflow:hidden;color:#1f2328}
  .strip{height:54px;background:#dfe1e5;display:flex;align-items:flex-end;padding-left:22px;gap:8px}
  .strip b{width:13px;height:13px;border-radius:50%;background:#b8bcc4;margin:0 0 20px}
  .strip b:nth-of-type(3){margin-right:18px}
  .tab{height:40px;min-width:250px;padding:0 18px;border-radius:11px 11px 0 0;display:flex;align-items:center;gap:11px;font-size:20px;color:#4b5058}
  .tab.active{background:#fff;color:#1f2328}
  .tab i{width:16px;height:16px;border-radius:50%;background:#9aa0aa}
  .bar{height:64px;display:flex;align-items:center;padding:0 22px;gap:12px;border-bottom:1px solid #e4e6ea}
  .address{flex:1;height:40px;border-radius:20px;background:#f1f3f4;display:flex;align-items:center;padding:0 20px;font-size:22px;color:#3c4043}
  .bar u{width:6px;height:26px;border-radius:3px;background:radial-gradient(circle,#8a9099 2.6px,transparent 3px) 0 0/6px 9px}
  .page{padding:34px 44px}
  .row{display:flex;align-items:center;gap:18px;height:58px;border-bottom:1px solid #eceef1}
  .row i{width:12px;height:12px;border-radius:50%;background:#0969da}
  .row s{height:14px;border-radius:7px;background:#e3e6ea}
  .zoom{position:absolute;right:205px;top:236px;width:250px;height:250px;border-radius:50%;background:#fff;border:6px solid #7477ff;display:flex;align-items:center;justify-content:center;box-shadow:0 12px 32px rgba(0,0,0,.35)}
  .click .bar .button{border-radius:50%;box-shadow:0 0 0 4px #7477ff}
  .states{display:grid;grid-template-columns:repeat(5,1fr);gap:22px;margin-top:64px}
  .state{background:#fff;color:#1f2328;border-radius:18px;padding:52px 12px 44px;text-align:center;box-shadow:0 18px 50px rgba(0,0,0,.4)}
  .state h2{margin:26px 0 0;font-size:29px;line-height:1.2}
  .tile{width:440px;height:280px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:18px}
  .tile h1{font-size:33px;letter-spacing:-.6px}
`;

const state = (shown, title) => `<div class="state">${button(shown, 76)}<h2>${title}</h2></div>`;

const images = [
  [
    'screenshot-1',
    1280,
    800,
    `<div class="shot"><h1>Unread GitHub notifications,<br>on your toolbar</h1><p class="sub">The number on the icon is your unread count.<br>No badge means nothing is unread.</p>
      ${browser(counted(7), [['New Tab', true, 'Search or type a URL']], '')}<div class="zoom">${button(counted(7), 112)}</div></div>`,
  ],
  [
    'screenshot-2',
    1280,
    800,
    `<div class="shot click"><h1>One click opens<br>your notifications</h1><p class="sub">If a notifications tab is already open,<br>the click goes to that tab.</p>
      ${browser(counted(7), [['Notifications', true, 'github.com/notifications'], ['New Tab', false, '']], rows(7))}</div>`,
  ],
  [
    'screenshot-3',
    1280,
    800,
    `<div class="shot middle"><h1>The icon tells you when it does not know</h1><p class="sub">An empty icon is never a guess. It means nothing is unread.</p><div class="states">
      ${state(counted(7), '7 unread')}
      ${state(counted(0), 'None unread')}
      ${state(failed('signedOut'), 'Signed out')}
      ${state(failed('offline'), 'Offline')}
      ${state(failed('unreadable'), 'Not known')}
    </div></div>`,
  ],
  [
    'promo-small',
    440,
    280,
    `<div class="tile">${button(counted(7), 84)}<h1>Alter GitHub Notifier</h1></div>`,
  ],
];

fs.mkdirSync(output, { recursive: true });
const chrome = await chromium.launch({ executablePath: chromiumPath(), headless: true });
for (const [name, width, height, html] of images) {
  const page = await chrome.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
  await page.setContent(`<style>${css}</style>${html}`);
  const file = path.join(output, `${name}.jpg`);
  await page.screenshot({ path: file, type: 'jpeg', quality: 95 });
  await page.close();
  console.log(file);
}
const page = await chrome.newPage({ viewport: { width: 128, height: 128 }, deviceScaleFactor: 1 });
await page.setContent(`<style>html,body{margin:0;background:transparent}svg{display:block;width:96px;height:96px;margin:16px}</style>${svg}`);
await page.screenshot({ path: path.join(output, 'icon-128.png'), omitBackground: true });
await page.close();
console.log(path.join(output, 'icon-128.png'));
await chrome.close();
