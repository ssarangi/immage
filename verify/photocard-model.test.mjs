// SPDX-License-Identifier: GPL-3.0-or-later
// photoCardModel.ts: the rows of the hover card per state, its placement (flip, clamp, never on the cell) and the dwell and cancel logic.
import test from 'node:test';
import assert from 'node:assert/strict';
import { CARD_W, DEFAULT_DELAY, EDGE, Lru, NEIGHBOR_DELAY, NO_DWELL, cardHeight, cardRows, dwellStep, exposureText, keywordChips, nearestDelay, placeCard }
  from '../app/src/photoCardModel.ts';

const tr = (k, v) => v ? `${k}${JSON.stringify(v)}` : k;
const exif = { maker: 'Sony', model: 'Sony ILCE-7M4', lens: 'FE 35mm F1.8', exposure: 1 / 250, aperture: 1.8, iso: 400, focal_length: 35,
  exposure_bias: 0, datetime: '2024:06:14 18:42:07' };
const entry = (o = {}) => ({ path: '/p/Trip/IMG_1.ARW', filename: 'IMG_1.ARW', rating: 3, rejected: false, labels: 0, edited: false, width: 6048, height: 4024,
  exif, keywords: ['Travel|Italy', 'darktable|format|raw', 'sunset'], ...o });
const input = (o = {}) => ({ entry: entry(), types: 'ARW', pair: null, plan: false, cull: null, facesOn: false, eye: null, people: undefined, ...o });
const ids = (c) => cardRows(c, tr, 'en-GB').map((r) => r.id);

test('rows per state', () => {
  assert.deepEqual(ids(input()), ['header', 'status', 'capture', 'exposure', 'gear', 'file', 'keywords']);
  assert.deepEqual(ids(input({ facesOn: true, plan: true, pair: { names: ['IMG_1.JPG'], stacked: true } })),
    ['header', 'status', 'capture', 'exposure', 'gear', 'file', 'faces', 'keywords', 'cull', 'pair']);
  const remote = ids(input({ entry: entry({ remote: {} }), facesOn: true, plan: true }));
  assert.ok(!remote.includes('faces') && !remote.includes('cull') && remote.at(-1) === 'foot');
  assert.equal(ids(input({ offline: true })).at(-1), 'foot');
});

test('late data never changes the rows or the height', () => {
  const a = input({ facesOn: true, plan: true }), b = { ...a, people: { names: ['Anna'], unnamed: 2, count: 3 }, eye: 'closed', cull: { badge: 'best', group: 3, reason: 'bestInGroup' } };
  const ra = cardRows(a, tr), rb = cardRows(b, tr);
  assert.deepEqual(ra.map((r) => [r.id, r.h, 0]), rb.map((r) => [r.id, r.h, 0]));
  assert.equal(cardHeight(ra), cardHeight(rb));
  assert.ok(ra.find((r) => r.id === 'faces').lines[0].skeleton);
  assert.match(rb.find((r) => r.id === 'faces').lines[0].text, /Anna/);
  assert.equal(rb.find((r) => r.id === 'faces').lines[1].tone, 'warn');
});

test('copy and values', () => {
  assert.equal(exposureText(exif), '35 mm   f/1.8   1/250 s   ISO 400');
  assert.match(exposureText({ ...exif, exposure_bias: -0.7 }), /-0\.7 EV$/);
  assert.doesNotMatch(exposureText({ ...exif, exposure_bias: -3.4028234663852886e+38 }), /EV/);
  assert.equal(exposureText({ ...exif, exposure: 0, aperture: 0, iso: 0, focal_length: 0 }), '');
  const rows = cardRows(input({ entry: entry({ exif: { ...exif, datetime: '', file_datetime: '' }, rejected: true, copy: true, version: 2, edited: true, width: 0, height: 0 }) }), tr);
  assert.equal(rows[2].lines[0].text, 'photoCard.notRecorded');
  assert.deepEqual(rows[0].tags, ['ARW', 'photoCard.virtualCopy{"n":2}', 'photoCard.edited']);
  assert.equal(rows[1].lines[0].tone, 'bad');
  assert.equal(rows.find((r) => r.id === 'file').lines[0].text, '-   ARW');
  assert.equal(cardRows(input(), tr).find((r) => r.id === 'file').lines[0].text, '6048 x 4024 (24.3 MP)   ARW');
  assert.equal(cardRows(input({ fileBytes: 44_150_000 }), tr).find((r) => r.id === 'file').lines[0].text, '6048 x 4024 (24.3 MP)   42.1 MB   ARW');
  assert.equal(cardRows(input(), tr).find((r) => r.id === 'file').lines[1].text, 'Trip');
});

test('keywords: leaf names, no darktable tags, six chips and a count', () => {
  assert.deepEqual(keywordChips(['Travel|Italy', 'darktable|x', 'sunset', 'sunset']), ['Italy', 'sunset']);
  const many = Array.from({ length: 9 }, (_, i) => `k${i}`);
  const r = cardRows(input({ entry: entry({ keywords: many }), autoKeywords: ['k1'] }), tr).find((x) => x.id === 'keywords');
  assert.equal(r.chips.length, 6);
  assert.equal(r.chips[1].auto, true);
  assert.equal(r.more, 'photoCard.more{"n":3}');
  assert.equal(cardRows(input({ entry: entry({ keywords: [] }) }), tr).find((x) => x.id === 'keywords').lines[0].text, '-');
});

const inside = (p, h, v) => p.left >= EDGE && p.top >= EDGE && p.left + CARD_W <= v.w - EDGE && p.top + h <= v.h - EDGE;
const hit = (c, p, h) => p.left < c.right && p.left + CARD_W > c.left && p.top < c.bottom && p.top + h > c.top;
test('placement: right, flipped left, clamped, never on the cell', () => {
  for (const v of [{ w: 1280, h: 800 }, { w: 600, h: 500 }]) {
    const h = 330, cw = 190, ch = 150;
    for (const [x, y] of [[8, 8], [v.w - cw - 8, 8], [8, v.h - ch - 8], [v.w - cw - 8, v.h - ch - 8], ...(v.w > 1000 ? [[(v.w - cw) / 2, (v.h - ch) / 2]] : [])]) {   // a middle cell of a 600x500 window has no room on any side
      const cell = { left: x, top: y, right: x + cw, bottom: y + ch };
      for (const mode of ['side', 'above']) {
        const p = placeCard(cell, { w: CARD_W, h }, v, mode);
        assert.ok(inside(p, h, v), `${v.w}x${v.h} ${mode} at ${x},${y} leaves the window: ${JSON.stringify(p)}`);
        assert.ok(!hit(cell, p, h), `${v.w}x${v.h} ${mode} at ${x},${y} covers the cell`);
      }
    }
  }
  const cell = { left: 100, top: 100, right: 290, bottom: 250 };
  assert.equal(placeCard(cell, { w: CARD_W, h: 300 }, { w: 1280, h: 800 }).left, 298);
  const right = { left: 1000, top: 100, right: 1190, bottom: 250 };
  assert.equal(placeCard(right, { w: CARD_W, h: 300 }, { w: 1280, h: 800 }).left, 1000 - 8 - CARD_W);
  assert.equal(placeCard({ left: 100, top: 780, right: 290, bottom: 795 }, { w: CARD_W, h: 300 }, { w: 1280, h: 800 }, 'side').top, 800 - 300 - EDGE);
  // the strip: above, centred
  const strip = { left: 600, top: 700, right: 760, bottom: 790 };
  const a = placeCard(strip, { w: CARD_W, h: 300 }, { w: 1280, h: 800 }, 'above');
  assert.deepEqual([a.left, a.top], [680 - CARD_W / 2, 700 - 8 - 300]);
});

test('dwell: the delay, then a neighbour after 150 ms, and every cancel', () => {
  let r = dwellStep(NO_DWELL, { type: 'enter', key: 'a' }, 600);
  assert.equal(r.wait, 600);
  r = dwellStep(r.state, { type: 'fire', key: 'a' }, 600);
  assert.equal(r.state.shown, 'a');
  r = dwellStep(r.state, { type: 'enter', key: 'b' }, 600);
  assert.deepEqual([r.state.shown, r.wait], [null, NEIGHBOR_DELAY]);
  r = dwellStep(r.state, { type: 'fire', key: 'b' }, 600);
  assert.equal(r.state.shown, 'b');
  // leaving to the gap and on to a neighbour keeps the short wait; away long enough it is a new dwell
  let g = dwellStep(r.state, { type: 'leave' }, 600);
  assert.equal(dwellStep(g.state, { type: 'enter', key: 'c' }, 600).wait, NEIGHBOR_DELAY);
  g = dwellStep(g.state, { type: 'exit' }, 600);
  assert.equal(dwellStep(g.state, { type: 'enter', key: 'c' }, 600).wait, 600);
  // a stale fire (the pointer moved on) shows nothing
  const e = dwellStep(NO_DWELL, { type: 'enter', key: 'x' }, 600).state;
  assert.equal(dwellStep(dwellStep(e, { type: 'leave' }, 600).state, { type: 'fire', key: 'x' }, 600).state.shown, null);
  assert.equal(dwellStep(e, { type: 'fire', key: 'y' }, 600).state.shown, null);
  // press, wheel, Escape, blur: all `cancel`
  const shown = dwellStep(e, { type: 'fire', key: 'x' }, 600).state;
  assert.deepEqual(dwellStep(shown, { type: 'cancel' }, 600).state, NO_DWELL);
  // I: no delay, and again closes
  const t = dwellStep(NO_DWELL, { type: 'toggle', key: 'k' }, 600);
  assert.deepEqual([t.state.shown, t.wait], ['k', null]);
  assert.deepEqual(dwellStep(t.state, { type: 'toggle', key: 'k' }, 600).state, NO_DWELL);
  assert.equal(nearestDelay(1500), 1500);
  assert.equal(nearestDelay(7), DEFAULT_DELAY);
});

test('the people read remembers 200 photos, least recently used first', () => {
  const c = new Lru(200);
  for (let i = 0; i < 200; i++) c.set(`p${i}`, i);
  c.get('p0');
  c.set('p200', 200);
  assert.equal(c.size, 200);
  assert.equal(c.get('p1'), undefined);
  assert.equal(c.get('p0'), 0);
});
