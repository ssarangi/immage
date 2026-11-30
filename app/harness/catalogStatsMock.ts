// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 the Immage authors

// Fixtures for the Catalog tab of Statistics (statistics.html?section=catalog&state=...): replies of `catalog_stats`
// built in code, and a StatsApi whose `catalog` answers the current state. `window.__catalog.set(name)` switches
// state and fires the page's event, as a scan's progress would. Nothing here reads a file.
import type { CatalogStats, StatsPipeline, StatsSource } from "../src/bindings";
import type { StatsApi } from "../src/statsApi";

export const CATALOG_STATES = ["empty", "firstindex", "normal", "offline", "error", "large", "running", "faces", "mixed"] as const;
export type CatalogState = (typeof CATALOG_STATES)[number];

const NOW = Math.floor(new Date("2026-11-20T12:00:00Z").getTime() / 1000);
const DAY = 86400;

const pipe = (total: number, done: number, o: Partial<StatsPipeline> = {}): StatsPipeline => ({
  enabled: true, known: true, total, done, pending: 0, not_scanned: total - done, failed: 0, skipped_network: 0, confirmed: null, unreviewed: null, bytes: 0, ...o,
});

function source(id: number, name: string, kind: string, photos: number, o: Partial<StatsSource> = {}): StatsSource {
  return {
    id, name, kind, state: "online", scan_state: "idle", enabled: true, photos, missing: 0, bytes: photos * 24_000_000,
    raw: Math.round(photos * 0.62), jpeg: Math.round(photos * 0.36), other: photos - Math.round(photos * 0.62) - Math.round(photos * 0.36),
    last_scan: NOW - 3600 * (id + 1), as_of: NOW - 3600 * (id + 1), error: null,
    metadata_done: photos, metadata_pending: 0, thumbnails_done: photos, faces_done: Math.round(photos * 0.4), ...o,
  };
}

const years = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => ({ year: from + i, photos: from + i === 2013 || from + i === 2014 ? 0 : 900 + ((i * 7919) % 6000) }));
const months = () => Array.from({ length: 24 }, (_, i) => ({ year: 2024 + Math.floor((i + 11) / 12), month: ((i + 11) % 12) + 1, photos: i % 5 === 0 ? 0 : 200 + ((i * 331) % 1800) }));

function totalsOf(list: StatsSource[]): CatalogStats["totals"] {
  const sum = (f: (s: StatsSource) => number) => list.reduce((a, s) => a + f(s), 0);
  return {
    photos: sum((s) => s.photos), missing: sum((s) => s.missing), bytes: sum((s) => s.bytes), raw: sum((s) => s.raw), jpeg: sum((s) => s.jpeg), other: sum((s) => s.other),
    raw_bytes: sum((s) => s.raw * 28_000_000), jpeg_bytes: sum((s) => s.jpeg * 9_000_000), other_bytes: sum((s) => s.other * 3_000_000),
    sources: list.length, online: list.filter((s) => s.state === "online").length, offline: list.filter((s) => s.state !== "online").length,
  };
}

function types(photos: number): CatalogStats["types"] {
  const t = [["raf", "raw", 0.36], ["arw", "raw", 0.2], ["jpg", "jpeg", 0.3], ["dng", "raw", 0.06], ["heic", "other", 0.04], ["png", "other", 0.02], ["mp4", "other", 0.015], ["tif", "other", 0.005]] as const;
  return t.map(([ext, cls, f]) => ({ ext, class: cls, photos: Math.round(photos * f), bytes: Math.round(photos * f) * (cls === "raw" ? 28_000_000 : 9_000_000) }));
}

export function fixture(state: CatalogState, tick = 0): CatalogStats {
  const base = (list: StatsSource[], o: Partial<CatalogStats> = {}): CatalogStats => {
    const totals = totalsOf(list);
    const n = totals.photos;
    return {
      as_of: NOW, schema: 5, db_bytes: 148_000_000 + n * 120, jobs_running: 0, totals, types: types(n), sources: list,
      time: { oldest: Date.UTC(2009, 2, 14) / 1000, newest: Date.UTC(2026, 10, 18) / 1000, undated: 312, odd_dates: 4, added_7d: 1240, added_30d: 5981, years: years(2009, 2026), months: months() },
      pipelines: {
        metadata: pipe(n, n - 40, { failed: 12, pending: 28 }),
        thumbnails: pipe(n, n - 900, { pending: 700, bytes: 3_100_000_000 }),
        faces: pipe(n, Math.round(n * 0.4), { pending: 2000, failed: 3, skipped_network: Math.round(n * 0.2), confirmed: 4200, unreviewed: 9300 }),
        keywords: { ...pipe(n, 0), enabled: false, known: false },
        search: pipe(n, Math.round(n * 0.7), { pending: 1000 }),
      },
      ...o,
    };
  };
  const three = () => [source(1, "Pictures", "local", 21_000), source(2, "NAS photos", "nas", 17_500, { faces_done: 0 }), source(3, "Old drive", "drive", 3_360)];
  switch (state) {
    case "empty": return base([]);
    case "firstindex": {
      const list = [source(1, "Pictures", "local", 21_000 + tick * 500, { metadata_done: 0, thumbnails_done: 0, faces_done: 0, scan_state: "scanning" }),
        source(2, "NAS photos", "nas", 17_500, { metadata_done: 0, thumbnails_done: 0, faces_done: 0 }), source(3, "Old drive", "drive", 3_360, { metadata_done: 0, thumbnails_done: 0, faces_done: 0 })];
      const n = totalsOf(list).photos;
      return base(list, {
        jobs_running: 2, time: { oldest: null, newest: null, undated: n, odd_dates: 0, added_7d: n, added_30d: n, years: [], months: [] },
        pipelines: { metadata: pipe(n, 0, { pending: n, not_scanned: 0 }), thumbnails: pipe(n, 0), faces: { ...pipe(n, 0), known: false }, keywords: { ...pipe(n, 0), enabled: false, known: false }, search: { ...pipe(n, 0), known: false } },
      });
    }
    case "running": {
      const list = three();
      const n = totalsOf(list).photos;
      return base(list, { jobs_running: 1, pipelines: { ...base(list).pipelines, thumbnails: pipe(n, 30_000 + tick * 2000, { pending: n - 30_000 - tick * 2000 - 100, not_scanned: 100 }) } });
    }
    case "offline": {
      const list = three();
      list[2] = { ...list[2], state: "offline", as_of: NOW - 40 * DAY, last_scan: NOW - 40 * DAY };
      return base(list);
    }
    case "faces": {
      const b = base(three());
      return { ...b, pipelines: { ...b.pipelines, faces: { ...pipe(b.totals.photos, 0), known: false } } };
    }
    case "mixed": {
      const list = three();
      list[1] = { ...list[1], error: "permission denied while reading /mnt/nas/photos", scan_state: "attention" };
      list[2] = { ...list[2], state: "asleep" };
      return base(list, { totals: { ...totalsOf(list), missing: 9 } });
    }
    case "large": {
      const list = Array.from({ length: 60 }, (_, i) => source(i + 1, `Source ${i + 1} with a rather long name`, i % 3 === 0 ? "nas" : i % 3 === 1 ? "drive" : "local", 40_000 + i * 1000, i % 11 === 5 ? { state: "offline" } : {}));
      return base(list);
    }
    default: return base(three());
  }
}

/** the page's StatsApi for the Catalog tab: `rest` (the photo tabs' mock) answers everything else, the catalog members answer from the state */
export function createCatalogMock(initial: CatalogState, delayMs = 0, rest: Partial<StatsApi> = {}): StatsApi & { set(state: CatalogState): void } {
  let state = initial, tick = 0;
  const listeners = new Set<() => void>();
  const api = {
    ...rest,
    async catalog() {
      if (delayMs) await new Promise((r) => setTimeout(r, delayMs));
      if (state === "error") throw new Error("database is locked: could not read catalog.sqlite");
      return fixture(state, tick++);
    },
    onCatalogEvent(cb: () => void) { listeners.add(cb); return () => { listeners.delete(cb); }; },
    set(next: CatalogState) { state = next; listeners.forEach((l) => l()); },
  };
  (window as unknown as { __catalog: unknown }).__catalog = api;
  return api as unknown as StatsApi & { set(state: CatalogState): void };
}
