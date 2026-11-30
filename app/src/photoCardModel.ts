// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 the Immage authors

// The grid hover card, as data: which rows a photo's card has, what each says, where the card goes and when it
// shows (notes/grid-hover-card-spec.md). Pure and free of React, so verify/photocard-model.test.mjs runs it under Node.
// Every row has a fixed height and the set of rows depends only on things known when the card opens, so late data
// (people names) fills a reserved row and never resizes the card.

// the folder's name, from a path with "/" or "\\" (paths.ts, kept out of the imports so Node runs this file bare)
const folderName = (p: string) => p.split(/[\\/]/).filter(Boolean).slice(0, -1).pop() ?? "";

export type Tr = (key: string, vars?: Record<string, unknown>) => string;

export type CardExif = {
  maker: string; model: string; lens: string; exposure: number; aperture: number; iso: number;
  focal_length: number; exposure_bias: number; datetime: string; file_datetime?: string;
};
export type CardEntry = {
  path: string; filename: string; rating: number; rejected: boolean; labels: number; edited: boolean;
  width: number; height: number; exif: CardExif; keywords?: string[]; version?: number; copy?: boolean;
  remote?: unknown;
};
export type CardCull = { badge: "best" | "keep" | "reject"; group: number | null; reason: string };
// the photo_card command's reply for one photo
export type CardExtra = { bytes: number | null; autoKeywords: string[] };
export type CardPeople = { names: string[]; unnamed: number; count: number };

// everything a card shows that is not in the entry
export type CardInput = {
  entry: CardEntry;
  types: string;                                   // "ARW+JPG": the cell's type label
  pair: { names: string[]; stacked: boolean } | null;
  plan: boolean;                                   // an Auto Cull plan is under review (adds the cull row to every card)
  cull: CardCull | null;
  facesOn: boolean;                                // Faces is on (adds the people row)
  eye: "open" | "semi" | "closed" | null;          // the cached verdict, null while unknown
  people: CardPeople | undefined;                  // undefined until the read arrives
  // phase 2 (the photo_card command): left undefined, the file size is simply not in the file row
  fileBytes?: number | null;
  autoKeywords?: readonly string[];
  offline?: boolean;
};

export type Line = { text?: string; skeleton?: boolean; tone?: "warn" | "bad" | "muted" };
export type RowId = "header" | "status" | "capture" | "exposure" | "gear" | "file" | "faces" | "keywords" | "cull" | "pair" | "foot";
export type Row = {
  id: RowId; h: number; lines: Line[];
  tags?: string[];                    // header: the type, the copy, Edited
  stars?: number; labels?: number; rejected?: boolean;       // status
  chips?: { text: string; auto: boolean }[]; more?: string;  // keywords
};

export const CARD_W = 300;
export const PAD = 10;
export const GAP = 4;
export const EDGE = 8;                 // the least distance to a window edge
export const SIDE_GAP = 8;             // between the card and its cell
export const ROW_H: Record<RowId, number> = {
  header: 20, status: 18, capture: 18, exposure: 18, gear: 36, file: 36, faces: 36, keywords: 24, cull: 36, pair: 18, foot: 16,
};
export const MAX_CHIPS = 6;

export const isRemoteEntry = (e: CardEntry) => !!e.remote;

const finite = (n: number) => Number.isFinite(n) && n > 0;

export function shutterText(s: number): string {
  if (!finite(s)) return "";
  return s >= 1 ? `${+s.toFixed(1)} s` : `1/${Math.round(1 / s)} s`;
}

export function exposureText(e: CardExif): string {
  const parts = [
    finite(e.focal_length) ? `${Math.round(e.focal_length)} mm` : "",
    finite(e.aperture) ? `f/${+e.aperture.toFixed(1)}` : "",
    shutterText(e.exposure),
    finite(e.iso) ? `ISO ${Math.round(e.iso)}` : "",
    // a photo with no value carries the engine's -FLT_MAX, so only a believable bias counts
    Number.isFinite(e.exposure_bias) && Math.abs(e.exposure_bias) <= 20 && e.exposure_bias !== 0 ? `${e.exposure_bias > 0 ? "+" : "-"}${+Math.abs(e.exposure_bias).toFixed(2)} EV` : "",
  ].filter(Boolean);
  return parts.join("   ");
}

// "YYYY:MM:DD HH:MM:SS(.mmm)" as the locale writes it, or "" when it is not one
export function captureText(exif: CardExif, locale?: string): string {
  const raw = exif.datetime || exif.file_datetime || "";
  const m = /^(\d{4}):(\d{2}):(\d{2}) (\d{2}):(\d{2}):(\d{2})/.exec(raw);
  if (!m) return "";
  const d = new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString(locale, { weekday: "short", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

export function gearLines(e: CardExif): [string, string] {
  const body = (e.model.startsWith(e.maker) ? e.model : `${e.maker} ${e.model}`).trim();
  return [body, e.lens.trim()];
}

export function bytesText(n: number): string {
  if (n >= 1 << 30) return `${+(n / (1 << 30)).toFixed(1)} GB`;
  if (n >= 1 << 20) return `${+(n / (1 << 20)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(n / 1024))} KB`;
}

// a darktable tag as one chip: its last level, the program's own tags left out
export function keywordChips(keywords: readonly string[] | undefined): string[] {
  const seen = new Set<string>();
  for (const k of keywords ?? []) {
    if (k.startsWith("darktable|")) continue;
    const leaf = k.split("|").pop()!.trim();
    if (leaf) seen.add(leaf);
  }
  return [...seen];
}

const dash = (): Line[] => [{ text: "-", tone: "muted" }];

// the rows of one photo's card, top to bottom. The same input without its late data (people) has the same rows
export function cardRows(c: CardInput, tr: Tr, locale?: string): Row[] {
  const e = c.entry, remote = isRemoteEntry(e), rows: Row[] = [];
  const row = (id: RowId, lines: Line[], extra: Partial<Row> = {}) => rows.push({ id, h: ROW_H[id], lines, ...extra });
  const tags = [c.types, e.copy ? tr("photoCard.virtualCopy", { n: e.version ?? 0 }) : "", e.edited ? tr("photoCard.edited") : ""].filter(Boolean);
  row("header", [{ text: e.filename }], { tags });
  row("status", [], { stars: e.rating, labels: e.labels, rejected: e.rejected,
    ...(e.rejected ? { lines: [{ text: tr("photoCard.rejected"), tone: "bad" as const }] } : {}) });
  const when = captureText(e.exif, locale);
  row("capture", [when ? { text: when } : { text: tr("photoCard.notRecorded"), tone: "muted" }]);
  row("exposure", exposureText(e.exif) ? [{ text: exposureText(e.exif) }] : dash());
  const [body, lens] = gearLines(e.exif);
  row("gear", body || lens ? [{ text: body || "-" }, { text: lens }] : dash());
  const ext = (e.filename.match(/\.([^.]+)$/)?.[1] ?? "").toUpperCase();
  const mp = e.width > 0 && e.height > 0 ? `${e.width} x ${e.height} (${+(e.width * e.height / 1e6).toFixed(1)} MP)` : "-";
  const size = typeof c.fileBytes === "number" ? bytesText(c.fileBytes) : "";
  row("file", [{ text: [mp, size, ext].filter(Boolean).join("   ") }, { text: remote ? "" : folderName(e.path), tone: "muted" }]);
  if (!remote && c.facesOn) {
    const p = c.people;
    const who = !p ? { skeleton: true } : p.count === 0 ? { text: tr("photoCard.noFaces"), tone: "muted" as const }
      : { text: tr("photoCard.people", { names: [...p.names, ...(p.unnamed ? [tr("photoCard.unnamed", { n: p.unnamed })] : [])].join(", ") }) };
    const eyes: Line = c.eye === "closed" || c.eye === "semi" ? { text: tr(c.eye === "closed" ? "cull.eyes.closed" : "cull.eyes.semi"), tone: "warn" } : {};
    row("faces", [who, eyes]);
  }
  const words = keywordChips(e.keywords), auto = new Set(c.autoKeywords ?? []);
  row("keywords", words.length ? [] : dash(), { chips: words.slice(0, MAX_CHIPS).map((text) => ({ text, auto: auto.has(text) })),
    ...(words.length > MAX_CHIPS ? { more: tr("photoCard.more", { n: words.length - MAX_CHIPS }) } : {}) });
  if (c.plan && !remote) {
    const d = c.cull;
    row("cull", !d ? dash() : [{ text: `${tr(`cull.badge.${d.badge}`)}${d.group !== null ? ` · ${tr("cull.badge.set", { n: d.group })}` : ""}`,
      tone: d.badge === "reject" ? "bad" : undefined }, { text: tr(`cull.reason.${d.reason}`), tone: "muted" }]);
  }
  if (c.pair) row("pair", [{ text: tr("photoCard.pairedWith", { name: c.pair.names.join(", ") }) + ` · ${tr(c.pair.stacked ? "photoCard.stacked" : "photoCard.separate")}` }]);
  if (remote || c.offline) row("foot", [{ text: tr(remote ? "photoCard.remote" : "photoCard.offline"), tone: "muted" }]);
  return rows;
}

export const cardHeight = (rows: readonly Row[]) => PAD * 2 + rows.reduce((s, r) => s + r.h, 0) + GAP * Math.max(0, rows.length - 1);

export type Rect = { left: number; top: number; right: number; bottom: number };
export type Place = { left: number; top: number };
const hits = (a: Rect, b: Rect) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(v, Math.max(lo, hi)));

// where the card goes: beside the cell (right, else left) in the grid, above it (else below) in the strip, with the other
// pair of sides as the last resorts, clamped to the window and never on the cell while any side has room
export function placeCard(cell: Rect, size: { w: number; h: number }, view: { w: number; h: number }, mode: "side" | "above" = "side"): Place {
  const { w, h } = size, cx = (cell.left + cell.right) / 2, cy = (cell.top + cell.bottom) / 2;
  const x = (left: number) => clamp(left, EDGE, view.w - w - EDGE);
  const y = (top: number) => clamp(top, EDGE, view.h - h - EDGE);
  const sides: Record<string, Place> = {
    right: { left: cell.right + SIDE_GAP, top: y(cy - h / 2) },
    left: { left: cell.left - SIDE_GAP - w, top: y(cy - h / 2) },
    above: { left: x(cx - w / 2), top: cell.top - SIDE_GAP - h },
    below: { left: x(cx - w / 2), top: cell.bottom + SIDE_GAP },
  };
  const order = mode === "side" ? ["right", "left", "below", "above"] : ["above", "below", "right", "left"];
  const fits = (p: Place) => p.left >= EDGE && p.top >= EDGE && p.left + w <= view.w - EDGE && p.top + h <= view.h - EDGE;
  for (const s of order) if (fits(sides[s])) return sides[s];
  // nothing fits whole: the first side that clamps clear of the cell
  for (const s of order) {
    const p = { left: x(sides[s].left), top: y(sides[s].top) };
    if (!hits(cell, { left: p.left, top: p.top, right: p.left + w, bottom: p.top + h })) return p;
  }
  return { left: x(sides[order[0]].left), top: y(sides[order[0]].top) };
}

// ---- when the card shows ----
export const DELAYS = [300, 600, 1000, 1500] as const;
export const DEFAULT_DELAY = 600;
export const NEIGHBOR_DELAY = 150;       // a card was just open: the next cell's shows after this, with no new dwell
export const COOL_MS = 400;              // how long after leaving a cell the next cell still counts as a neighbour
export const nearestDelay = (ms: number) => DELAYS.includes(ms as never) ? ms : DEFAULT_DELAY;

export type Dwell = { hover: string | null; shown: string | null; warm: boolean };
export const NO_DWELL: Dwell = { hover: null, shown: null, warm: false };
export type DwellEvent =
  | { type: "enter"; key: string }     // the pointer is on a cell
  | { type: "leave" }                  // it left that cell (maybe for the gap before the next)
  | { type: "exit" }                   // it has been away for COOL_MS, or left the grid
  | { type: "cancel" }                 // press, wheel, drag, Escape, blur, a dialog
  | { type: "toggle"; key: string | null }   // the I key: no delay
  | { type: "fire"; key: string };     // the wait ended
// the next state, and how long to wait before sending `fire` for the hovered cell (null: no wait)
export function dwellStep(s: Dwell, ev: DwellEvent, delay: number): { state: Dwell; wait: number | null } {
  switch (ev.type) {
    case "enter":
      if (s.shown === ev.key) return { state: { ...s, hover: ev.key }, wait: null };
      return { state: { hover: ev.key, shown: null, warm: s.warm || s.shown !== null }, wait: s.warm || s.shown !== null ? NEIGHBOR_DELAY : delay };
    case "leave": return { state: { hover: null, shown: null, warm: s.warm || s.shown !== null }, wait: null };
    case "exit": case "cancel": return { state: NO_DWELL, wait: null };
    case "toggle": return s.shown !== null || ev.key === null ? { state: NO_DWELL, wait: null } : { state: { hover: ev.key, shown: ev.key, warm: true }, wait: null };
    case "fire": return s.hover === ev.key && s.shown === null ? { state: { ...s, shown: ev.key, warm: true }, wait: null } : { state: s, wait: null };
  }
}

// a small least-recently-used map for the people read (200 photos)
export class Lru<V> {
  private m = new Map<string, V>();
  private cap: number;
  constructor(cap = 200) { this.cap = cap; }
  get(k: string): V | undefined { const v = this.m.get(k); if (v !== undefined) { this.m.delete(k); this.m.set(k, v); } return v; }
  set(k: string, v: V) { this.m.delete(k); this.m.set(k, v); if (this.m.size > this.cap) this.m.delete(this.m.keys().next().value!); }
  clear() { this.m.clear(); }
  get size() { return this.m.size; }
}
