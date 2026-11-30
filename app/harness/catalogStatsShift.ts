// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 the Immage authors

// The no-layout-shift test of the Catalog tab of Statistics. With three sources in every state, it records the rect
// of each fixed box (note line, hero, cards, Time card, every pipeline row, the Sources card and its rows, File
// types), then switches the page through live states (running, offline, mixed, first index, faces unknown, an error and
// back) the way a scan's events would, and reports the largest movement of any box. With `state=large` it
// checks the 40 px rows and that 60 sources are windowed. verify/catalog-stats-shift.test.mjs runs it in headless Chrome.
import type { CatalogState } from "./catalogStatsMock";

type R = { x: number; y: number; w: number; h: number };
const wait = (ms: number) => new Promise<void>((r) => { setTimeout(r, ms); });
const root = () => document.querySelector<HTMLElement>(".stats-view")!;
const rect = (e: Element): R => { const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; };
const FIXED = [".st-cat-note", ".st-hero", ".st-hero-body", ".st-stats-cat", ".st-stats-cat .st-stat", ".st-nav", ".st-fbar", "#cat-dates", "#cat-coverage", "#cat-sources", "#cat-types",
  ".st-cat-dates", ".st-cat-dates .st-card-head", ".st-cat-months", ".st-cat-notes", ".st-cat-dates .st-insight-slot",
  ".st-cat-pipes", ".st-cat-pipe", ".st-cat-pipe-bar", ".st-cbar", ".st-cat-pipe-counts", ".st-ring", ".st-clegend", ".st-cat-srcbars", ".st-cat-srcbars .st-row", ".st-cat-sources", ".st-cat-src", ".st-cat-src > *",
  ".st-cat-types .st-card", ".st-cat-types .st-row", "#cat-health"];
// the Health section is last: its height follows the number of issues and moves nothing below it
const TOP_ONLY = new Set(["#cat-health"]);

function snapshot(): Map<string, R> {
  const out = new Map<string, R>();
  for (const sel of FIXED) Array.from(root().querySelectorAll(sel)).forEach((e, i) => { const r = rect(e); out.set(`${sel}#${i}`, TOP_ONLY.has(sel) ? { ...r, h: 0 } : r); });
  return out;
}

const settle = async (ms = 2600) => { await wait(ms); };

export async function runCatalogShiftTest(initial: CatalogState) {
  const api = (window as unknown as { __catalog: { set(s: CatalogState): void } }).__catalog;
  await settle(900);
  if (initial === "large") {
    await settle(1500);
    const rows = Array.from(root().querySelectorAll<HTMLElement>(".st-cat-src[data-source]"));
    const body = root().querySelector<HTMLElement>(".st-cat-src-body")!;
    const spacers = Array.from(body.children).filter((c) => !c.classList.contains("st-cat-src")) as HTMLElement[];
    const pipeHeights = Array.from(root().querySelectorAll(".st-cat-pipe")).map((e) => rect(e).h);
    const sc = root().querySelector<HTMLElement>(".st-scroll")!;
    const before = rows.length;
    const rowHeights = [...new Set(rows.map((r) => rect(r).h))];
    const spacerTotal = spacers.reduce((a, s) => a + rect(s).h, 0) + rows.length * 40;
    body.scrollTop = 40 * 30; body.dispatchEvent(new Event("scroll")); await wait(200);
    const after = Array.from(root().querySelectorAll<HTMLElement>(".st-cat-src[data-source]"));
    const ids = after.map((r) => Number(r.dataset.source));
    void sc;
    return {
      ok: true, rows: before, rowHeights, pipeHeights: [...new Set(pipeHeights)],
      spacerTotal, scrolledFirst: ids[0], scrolledCount: ids.length, scrollHeight: body.scrollHeight,
    };
  }
  const steps: CatalogState[] = ["normal", "running", "offline", "mixed", "firstindex", "faces", "error", "normal", "running"];
  const base = (() => { api.set(initial); return null; })();
  void base;
  await settle();
  const first = snapshot();
  const failures: { step: string; box: string; delta: number }[] = [];
  let checked = 0, max = 0;
  const seen: Record<string, string> = {};
  const peek = (step: string) => { seen[step] = `${root().querySelector(".st-cat-note")?.textContent ?? ""} | ${root().querySelector("[data-fixed=pipe-thumbnails]")?.textContent ?? ""} | ${root().querySelector(".st-stats-cat")?.textContent ?? ""}`; };
  const compare = async (step: string) => {
    const now = snapshot();
    for (const [k, a] of first) {
      const b = now.get(k);
      if (!b) { failures.push({ step, box: `${k} (gone)`, delta: -1 }); continue; }
      checked++;
      const d = Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y), Math.abs(a.w - b.w), Math.abs(a.h - b.h));
      if (d > max) max = d;
      if (d > 0.01 && failures.length < 12) failures.push({ step, box: k, delta: Math.round(d * 100) / 100 });
    }
    if (now.size !== first.size) failures.push({ step, box: `box count ${now.size} vs ${first.size}`, delta: -1 });
  };
  for (const s of steps) {
    api.set(s);
    await settle();
    peek(s);
    await compare(s);
  }
  // the chart's switch
  const months = Array.from(root().querySelectorAll<HTMLButtonElement>(".st-cat-dates .st-seg button"))[1];
  months?.click(); await wait(150); await compare("months");
  Array.from(root().querySelectorAll<HTMLButtonElement>(".st-cat-dates .st-seg button"))[0]?.click(); await wait(150); await compare("years");
  const pipeHeights = [...new Set(Array.from(root().querySelectorAll(".st-cat-pipe")).map((e) => rect(e).h))];
  const rowHeights = [...new Set(Array.from(root().querySelectorAll(".st-cat-src[data-source]")).map((e) => rect(e).h))];
  return { ok: failures.length === 0, steps: steps.length, checked, maxDelta: Math.round(max * 100) / 100, failures, pipeHeights, rowHeights, seen };
}
