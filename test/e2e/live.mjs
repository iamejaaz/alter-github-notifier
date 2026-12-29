import assert from 'node:assert/strict';
import { browsers, newProfile, open, removeProfile } from './harness.mjs';

const found = browsers();
if (found.length === 0) {
  console.error('No browser found. Set CHROME_PATH or BRAVE_PATH.');
  process.exit(1);
}
let failed = false;
for (const browser of found) {
  const profile = newProfile();
  let session;
  try {
    session = await open(browser, null, profile, { live: true });
    const badge = await session.waitBadge((value) => value.status !== null && value.status !== 'unknown', { timeout: 30_000 });
    assert.deepEqual([badge.status, badge.text], ['signedOut', '!']);
    console.log(`PASS [${browser.name}] real github.com, signed out: badge "!"`);
  } catch (error) {
    failed = true;
    console.log(`FAIL [${browser.name}] ${error.message}`);
  } finally {
    await session?.close().catch(() => {});
    removeProfile(profile);
  }
}
process.exit(failed ? 1 : 0);
