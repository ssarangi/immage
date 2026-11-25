// SPDX-License-Identifier: GPL-3.0-or-later
// The grid hover card (app/harness/photocard.tsx runs the real Filmstrip and PhotoCard, and photocardTest.ts measures them): the
// card's box is the same before and after the people arrive, no cell moves, the card never overlaps the hovered cell at the four
// corners of a 1280x800 and a 600x500 window, stays inside the window, takes no pointer, and goes on Escape, a press, a wheel,
// blur, leaving, the I key and the preference. This starts a vite dev server and drives headless Chrome with --dump-dom. It
// skips when Chrome (/usr/bin/google-chrome, or $CHROME) or app/node_modules is missing.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const CHROME = process.env.CHROME ?? '/usr/bin/google-chrome';
const APP = fileURLToPath(new URL('../app/', import.meta.url));
const VITE = join(APP, 'node_modules/.bin/vite');
const PORT = 14600 + (process.pid % 50);
const skip = !existsSync(CHROME) ? `${CHROME} is not installed` : !existsSync(VITE) ? 'app/node_modules is missing' : false;
const profile = skip ? '' : mkdtempSync(join(tmpdir(), 'photocard-shift-'));
let server;

before(async () => {
  if (skip) return;
  server = spawn(VITE, ['--port', String(PORT), '--strictPort', '--host', '127.0.0.1'], { cwd: APP, stdio: 'ignore' });
  for (let i = 0; i < 100; i++) {
    try { if ((await fetch(`http://127.0.0.1:${PORT}/harness/photocard.html`)).ok) return; } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error('vite did not start');
});
after(() => { server?.kill(); if (profile) rmSync(profile, { recursive: true, force: true }); });

function report(query, size, flags = []) {
  const r = spawnSync(CHROME, ['--headless=new', '--no-sandbox', '--disable-gpu', `--user-data-dir=${profile}`, `--window-size=${size}`,
    '--virtual-time-budget=60000', ...flags, '--dump-dom', `http://127.0.0.1:${PORT}/harness/photocard.html?test=1&${query}`],
    { encoding: 'utf8', maxBuffer: 64 << 20, timeout: 170000 });
  assert.equal(r.status, 0, r.stderr);
  const m = /<pre id="card-report"[^>]*>([\s\S]*?)<\/pre>/.exec(r.stdout);
  assert.ok(m && m[1].trim(), 'card-report is empty');
  return JSON.parse(m[1].replaceAll('&quot;', '"').replaceAll('&amp;', '&').replaceAll('&lt;', '<').replaceAll('&gt;', '>'));
}

for (const [size, theme, dir] of [['1280,800', 'dark', 'ltr'], ['600,500', 'dark', 'ltr'], ['1280,800', 'light', 'rtl'], ['600,500', 'light', 'rtl']]) {
  test(`the photo card: no shift, never on its cell, closes: ${size} ${theme} ${dir}`, { skip }, () => {
    const r = report(`theme=${theme}&dir=${dir}&size=${size.startsWith('600') ? 110 : 150}`, size);
    assert.equal(r.error, undefined, r.error);
    assert.deepEqual(r.fail, []);
    assert.equal(r.cases.length, 7);
    assert.ok(r.cases.filter((c) => c.skeletons > 0).length >= 1, `late data had no reserved rows to fill: ${JSON.stringify(r.cases)}`);
    assert.equal(r.ok, true);
  });
}

test('the photo card checks fail on rows that resize with their content (negative control)', { skip }, () => {
  const r = report('theme=dark&break=1', '1280,800');
  assert.equal(r.ok, false);
  assert.ok(r.fail.some((f) => /moved or resized/.test(f)), 'the resize was not seen');
});
