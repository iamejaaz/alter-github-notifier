import fs from 'node:fs';
import { startFakeGitHub } from '../fake-github.mjs';
import { OUTPUT, browsers, newProfile, open, removeProfile } from './harness.mjs';
import { scenarios } from './scenarios.mjs';

const only = process.env.ONLY ? process.env.ONLY.split('|') : null;
const selected = scenarios.filter((scenario) => !only || only.some((part) => scenario.name.includes(part)));

async function runScenario(browser, scenario) {
  const github = await startFakeGitHub();
  const profile = newProfile();
  const context = { browser, github, profile, sessions: [], steps: [] };
  context.open = async () => {
    const session = await open(browser, github, profile);
    context.sessions.push(session);
    return session;
  };
  context.step = (text) => context.steps.push(text);
  const started = Date.now();
  try {
    await scenario.run(context);
    return { ok: true, steps: context.steps, ms: Date.now() - started };
  } catch (error) {
    return { ok: false, steps: context.steps, ms: Date.now() - started, error };
  } finally {
    for (const session of context.sessions) await session.close().catch(() => {});
    await github.close();
    removeProfile(profile);
  }
}

async function runBrowser(browser) {
  const results = [];
  for (const scenario of selected) {
    const result = await runScenario(browser, scenario);
    results.push({ scenario: scenario.name, ...result });
    const mark = result.ok ? 'PASS' : 'FAIL';
    console.log(`${mark} [${browser.name}] ${scenario.name} (${(result.ms / 1000).toFixed(1)}s)`);
    for (const step of result.steps) console.log(`       ${step}`);
    if (!result.ok) console.log(`       ${String(result.error?.stack ?? result.error).replace(/\n/g, '\n       ')}`);
  }
  return results;
}

fs.mkdirSync(OUTPUT, { recursive: true });
const found = browsers();
if (found.length === 0) {
  console.error('No browser found. Set CHROME_PATH or BRAVE_PATH.');
  process.exit(1);
}
console.log(`Browsers: ${found.map((browser) => browser.name).join(', ')}. Scenarios: ${selected.length}.`);
const all = (await Promise.all(found.map(runBrowser))).flat();
const failed = all.filter((result) => !result.ok);
console.log(`\n${all.length - failed.length} passed, ${failed.length} failed`);
process.exit(failed.length ? 1 : 0);
