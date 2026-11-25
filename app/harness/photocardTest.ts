// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 the Immage authors

// The hover card's checks, run in the page by harness/photocard.tsx (?test=1) and read by verify/photocard-shift.test.mjs:
// the card's box is identical before and after the people arrive, no cell moves, it never overlaps the hovered cell at the
// four corners, stays inside the window, takes no pointer, names itself for assistive tech only while shown, and goes on
// Escape, a press, a wheel, leaving the grid and with the preference off.
import { settings } from "../src/settings";

type H = { hover: (i: number) => HTMLElement; leave: () => void; key: (k: string) => void; toggle: () => void; reads: string[]; entries: { path: string }[] };
const wait = (ms: number) => new Promise<void>((done) => { setTimeout(done, ms); });
const box = (e: Element) => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.width, r.height].map((n) => Math.round(n * 100) / 100); };
const card = () => document.getElementById("photo-card");
const cells = () => [...document.querySelectorAll<HTMLElement>(".thumb[data-imgid]")];
const rects = () => JSON.stringify(cells().map(box));

export async function runPhotoCardTest(h: H) {
  const fail: string[] = [];
  for (let k = 0; k < 50 && !cells().length; k++) await wait(50);
  const before = rects();
  const cs = cells();
  const idOf = (c: HTMLElement) => cs.indexOf(c);
  // the corner cells of what is drawn, and a RAW with people, a remote one and one with eyes closed
  const byPos = (f: (a: DOMRect, b: DOMRect) => boolean) => cs.reduce((a, b) => (f(a.getBoundingClientRect(), b.getBoundingClientRect()) ? b : a));
  const corners = {
    topLeft: byPos((a, b) => b.top + b.left < a.top + a.left),
    topRight: byPos((a, b) => b.top - b.left < a.top - a.left),
    bottomLeft: byPos((a, b) => b.top - b.left > a.top - a.left),
    bottomRight: byPos((a, b) => b.top + b.left > a.top + a.left),
  };
  const out: Record<string, unknown> = { size: [innerWidth, innerHeight], cases: [] };
  const run = async (name: string, i: number) => {
    const cell = h.hover(i);
    await wait(120);
    if (card()) fail.push(`${name}: shown before the dwell`);
    await wait(260);
    const c = card();
    if (!c) { fail.push(`${name}: no card after the dwell`); return; }
    const a = box(c), cellBox = box(cell), skeletons = c.querySelectorAll(".skeleton").length;
    if (c.getAttribute("role") !== "tooltip") fail.push(`${name}: role`);
    if (cell.getAttribute("aria-describedby") !== "photo-card") fail.push(`${name}: aria-describedby`);
    if (cell.hasAttribute("title")) fail.push(`${name}: native title kept`);
    if (getComputedStyle(c).pointerEvents !== "none") fail.push(`${name}: takes the pointer`);
    if (a[2] !== 300) fail.push(`${name}: width ${a[2]}`);
    if (a[0] < 0 || a[1] < 0 || a[0] + a[2] > innerWidth || a[1] + a[3] > innerHeight) fail.push(`${name}: leaves the window ${a}`);
    const [cl, ct, cw, ch] = cellBox;
    if (a[0] < cl + cw && a[0] + a[2] > cl && a[1] < ct + ch && a[1] + a[3] > ct) fail.push(`${name}: covers its cell ${a} / ${cellBox}`);
    await wait(500);   // the faces read answers at 400 ms
    const b = box(card()!);
    const after = rects();
    if (JSON.stringify(a) !== JSON.stringify(b)) fail.push(`${name}: the card moved or resized when data arrived ${a} -> ${b}`);
    if (after !== before) fail.push(`${name}: a cell moved`);
    (out.cases as unknown[]).push({ name, card: a, after: b, skeletons, text: card()!.textContent!.slice(0, 160) });
    h.leave();
    await wait(50);
    if (card()) fail.push(`${name}: still shown after the pointer left`);
    if (cell.hasAttribute("aria-describedby")) fail.push(`${name}: aria-describedby kept`);
  };
  for (const [name, cell] of Object.entries(corners)) await run(name, idOf(cell));
  await run("pair raw", 0);
  await run("eyes closed", 3);
  await run("remote", h.entries.length - 1);

  // the ways out
  const outs: [string, () => void][] = [
    ["Escape", () => h.key("Escape")],
    ["a press", () => window.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }))],
    ["a wheel", () => window.dispatchEvent(new WheelEvent("wheel", { bubbles: true }))],
    ["the window losing focus", () => window.dispatchEvent(new Event("blur"))],
  ];
  for (const [name, f] of outs) {
    h.hover(2); await wait(400);
    if (!card()) { fail.push(`${name}: no card to close`); continue; }
    f(); await wait(30);
    if (card()) fail.push(`${name} did not close the card`);
  }
  // I toggles without a delay, and again closes
  h.toggle(); await wait(30);
  if (!card()) fail.push("I did not open the card");
  h.toggle(); await wait(30);
  if (card()) fail.push("I did not close the card");
  // the preference off: nothing shows
  settings.set("immage.hoverCard", "0");
  h.hover(2); await wait(450);
  if (card()) fail.push("the card showed with the preference off");
  settings.set("immage.hoverCard", "1");
  // one people read per photo shown, none for the remote photo
  if (h.reads.some((p) => !p.startsWith("/fixture/"))) fail.push("a read for a photo that is not local");
  out.reads = h.reads.length;
  return { ...out, fail, ok: fail.length === 0 };
}
