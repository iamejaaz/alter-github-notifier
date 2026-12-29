import fs from 'node:fs';
import * as pages from '../test/pages.mjs';

const fixtures = {
  'zero.html': pages.notificationsPage(0),
  'zero-with-counter.html': pages.zeroCounterPage(),
  'zero-without-sidebar.html': pages.zeroWithoutSidebarPage(),
  'one.html': pages.notificationsPage(1),
  'many.html': pages.notificationsPage(37),
  'more-than-a-page.html': pages.notificationsPage(137),
  'thousands.html': pages.notificationsPage(1234),
  'capped.html': pages.notificationsPage(5000, { label: '5,000+' }),
  'select-all-only.html': pages.inboxCounterMissingPage(12),
  'no-totals.html': pages.noTotalsPage(12),
  'changed.html': pages.changedPage(),
  'other-page.html': pages.otherPage('Pull requests'),
  'signed-out.html': pages.loginPage('https://github.com/notifications?query=is%3Aunread'),
};

const folder = new URL('../test/fixtures/', import.meta.url);
for (const [name, html] of Object.entries(fixtures)) fs.writeFileSync(new URL(name, folder), html);
