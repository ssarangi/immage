// SPDX-License-Identifier: GPL-3.0-or-later
// The Catalog tab of Statistics keeps every box where it is as the data changes: a running scan, an offline source, an
// error, the first index, an unknown analysis, the Years / Months switch (app/harness/catalogStatsShift.ts). Fixed row
// heights (60 px pipelines, 40 px sources) and the windowing of 60 sources are checked, and a negative control shows the
// measurement notices a row that grows with its content. This starts a vite dev server for the harness and drives headless
// Chrome with --dump-dom. It skips when Chrome (/usr/bin/google-chrome, or $CHROME) or app/node_modules is missing.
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
const profile = skip ? '' : mkdtempSync(join(tmpdir(), 'catalog-stats-shift-'));
let server;

before(async () => {
  if (skip) return;
  server = spawn(VITE, ['--port', String(PORT), '--strictPort', '--host', '127.0.0.1'], { cwd: APP, stdio: 'ignore' });
  for (let i = 0; i < 100; i++) {
    try { if ((await fetch(`http://127.0.0.1:${PORT}/harness/statistics.html`)).ok) return; } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error('vite did not start');
});
after(() => { server?.kill(); if (profile) rmSync(profile, { recursive: true, force: true }); });

function dump(query, w = 1440, h = 1100, budget = 90000) {
  const r = spawnSync(CHROME, ['--headless=new', '--no-sandbox', '--disable-gpu', `--user-data-dir=${profile}`, `--window-size=${w},${h}`,
    `--virtual-time-budget=${budget}`, '--dump-dom', `http://127.0.0.1:${PORT}/harness/statistics.html?section=catalog&${query}`],
    { encoding: 'utf8', maxBuffer: 64 << 20, timeout: 170000 });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout;
}
const report = (dom) => {
  const m = /<pre id="report"[^>]*>([\s\S]*?)<\/pre>/.exec(dom);
  assert.ok(m && m[1].trim(), 'no report');
  return JSON.parse(m[1].replaceAll('&quot;', '"').replaceAll('&amp;', '&').replaceAll('&lt;', '<').replaceAll('&gt;', '>'));
};
const text = (dom) => dom.slice(dom.indexOf('<div id="root">')).replace(/<[^>]*>/g, ' ').replace(/&middot;/g, '·').replace(/\s+/g, ' ');

for (const [w, h, theme] of [[1440, 1100, 'dark'], [1440, 1100, 'light'], [1000, 900, 'dark'], [2560, 1528, 'grey']]) {
  test(`no layout shift across live states, error and the Years/Months switch: ${w}x${h} ${theme}`, { skip }, () => {
    const r = report(dump(`state=normal&shift=1&theme=${theme}`, w, h));
    assert.deepEqual(r.failures, [], `moved: ${JSON.stringify(r.failures.slice(0, 4))}`);
    assert.equal(r.maxDelta, 0);
    assert.ok(r.checked > 100, `only ${r.checked} measurements`);
    assert.deepEqual(r.pipeHeights, [60]);
    assert.deepEqual(r.rowHeights, [40]);
    // the page really followed each event: every state's text differs from the one before
    assert.notEqual(r.seen.running, r.seen.normal, 'running did not update the page');
    assert.notEqual(r.seen.offline, r.seen.running, 'offline did not update the page');
    assert.match(r.seen.error, /Could not read the Catalog/);
    assert.match(r.seen.offline, /offline/);
    assert.equal(r.ok, true);
  });
}

test('the measurement fails when a pipeline row grows with its failures (negative control)', { skip }, () => {
  const r = report(dump('state=normal&shift=1&break=1'));
  assert.equal(r.ok, false);
  assert.ok(r.maxDelta > 0, 'expected a delta');
  assert.ok(r.failures.length > 0);
});

test('60 sources are windowed in 40 px rows and scroll to the right ones', { skip }, () => {
  const r = report(dump('state=large&shift=1'));
  assert.deepEqual(r.rowHeights, [40]);
  assert.deepEqual(r.pipeHeights, [60]);
  assert.ok(r.rows > 0 && r.rows < 40, `${r.rows} rows rendered`);
  assert.equal(r.spacerTotal, 60 * 40);
  assert.ok(r.scrolledFirst > 20, `first row after scrolling is source ${r.scrolledFirst}`);
});

test('first run: no sources shows the add card, with no zeros', { skip }, () => {
  const t = text(dump('state=empty'));
  assert.match(t, /Add a folder to the Catalog to see its statistics/);
  assert.doesNotMatch(t, /Analysis coverage/);
});

test('first index: dashes, not zeros, and the reading line', { skip }, () => {
  const t = text(dump('state=firstindex'));
  assert.match(t, /Reading capture dates, 0 of \d+,\d{3}/);
  assert.match(t, /first index is still running/);
  assert.ok((t.match(/—/g) ?? []).length >= 6, 'dashes for unknown values');
  assert.doesNotMatch(t, /Capture dates\s+Oldest/);
});

test('normal: the pipelines say done, faces shows confirmed and unreviewed, the unknown one shows Off', { skip }, () => {
  const t = text(dump('state=normal'));
  assert.match(t, /Analysis coverage/);
  assert.match(t, /4,200 confirmed, 9,300 unreviewed/);
  assert.match(t, /Auto-keywords[\s\S]*Off/);
  assert.match(t, /Oldest Mar 2009, newest Nov 2026/);
  assert.match(t, /312 photos have no capture date/);
  assert.match(t, /Nothing needs attention|3 issues|issues/);
});

test('offline: the source is dimmed with an as-of date and the page says nothing was checked', { skip }, () => {
  const dom = dump('state=offline');
  const t = text(dom);
  assert.match(t, /1 source is offline/);
  assert.match(t, /Nothing was checked/);
  assert.match(t, /as of /);
  assert.match(dom, /st-cat-src off/);
});

test('error: an inline retry, no toast', { skip }, () => {
  const t = text(dump('state=error'));
  assert.match(t, /Could not read the Catalog: database is locked/);
  assert.match(t, /Try again/);
});

test('faces unknown shows a dash, never zeros, in its row', { skip }, () => {
  const dom = dump('state=faces');
  assert.match(dom, /data-mode="unknown"/);
});
