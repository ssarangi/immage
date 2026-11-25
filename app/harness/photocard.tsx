// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 the Immage authors

// Dev-only harness for the grid hover card: the real Filmstrip (grid) with its real PhotoCard over fixture photos, an
// in-memory faces backend that answers after 400 ms, an Auto Cull plan and eye verdicts, in a plain browser, no Tauri.
//
//   /harness/photocard.html?theme=dark&dir=ltr&n=24&size=150
//
//   n       photos (default 24); size  the grid's cell height (default 150)
//   theme   a built-in theme id; dir  ltr | rtl
//   faces=0 Faces off (no people row); plan=0 no Auto Cull plan
//   mode    grid (default) | strip
//   test=1  runs photocardTest.ts and writes JSON into #card-report
//   break=1 adds styles that let rows resize with their content (the shift test must catch it)
// window.__h: `hover(i)`, `leave()`, `key(k)` drive the cell for photo i the way the pointer and keyboard do.
import "./tauriShim";
import { createRoot } from "react-dom/client";
import { useMemo, useState } from "react";
import "../src/styles.css";
import { BUILTIN_THEMES, THEME_TOKENS } from "../src/themes";
import { Filmstrip } from "../src/Filmstrip";
import { ThumbLoader, type ImageEntry } from "../src/library";
import { setCull } from "../src/cullStore";
import { decisionKey } from "../src/cullModel";
import { setEyeVerdicts } from "../src/eyesKnown";
import { setPeople, setPeopleApi, type PeopleApi, type PhotoFace } from "../src/peopleStore";
import { settings } from "../src/settings";
import { runPhotoCardTest } from "./photocardTest";

const q = new URLSearchParams(location.search);
const theme = BUILTIN_THEMES.find((t) => t.id === q.get("theme")) ?? BUILTIN_THEMES[0];
for (const token of THEME_TOKENS) document.documentElement.style.setProperty(`--${token}`, theme.colors[token]);
document.documentElement.style.colorScheme = theme.colorScheme;
document.documentElement.dataset.theme = theme.id;
document.documentElement.dataset.scheme = theme.colorScheme;
document.documentElement.dir = q.get("dir") === "rtl" ? "rtl" : "ltr";
document.body.style.cssText = "margin:0;background:var(--window)";
if (q.get("break") === "1") {   // rows that size to their content: the card then changes size when the people arrive
  const st = document.createElement("style");
  st.textContent = `.photo-card, .photo-card .pc-row { height: auto !important; } .photo-card .pc-line.skeleton { height: 0; margin: 0; }`;
  document.head.append(st);
}
settings.set("immage.hoverCardDelay", "300");

const N = Number(q.get("n") ?? 24), GRID = q.get("mode") !== "strip";
const pad = (n: number) => String(n).padStart(2, "0");
const exif = { maker: "Sony", model: "ILCE-7M4", lens: "FE 35mm F1.8", body_serial: "", exposure: 1 / 250, aperture: 1.8, iso: 400, focal_length: 35,
  exposure_bias: -0.7, focus_distance: 0, datetime: "2024:06:14 18:42:07" };
const entries: ImageEntry[] = Array.from({ length: N }, (_, i) => {
  const raw = i % 4 === 0;
  return {
    imgid: i + 1, path: `/fixture/Trip/IMG_${pad(i)}.${raw ? "ARW" : "JPG"}`, filename: `IMG_${pad(i)}.${raw ? "ARW" : "JPG"}`,
    rating: i % 6, rejected: i === 5, labels: i % 3 === 0 ? 3 : 0, edited: i % 5 === 0, width: 6048, height: 4024, version: 0,
    keywords: i % 2 ? ["Travel|Italy", "sunset", "beach", "family", "summer", "2024", "long walk", "dog", "friends"] : [],
    exif: i % 7 === 6 ? { ...exif, datetime: "", model: "", maker: "", lens: "" } : exif,
  } as ImageEntry;
});
// every fourth photo has a JPEG of the same name right after it: a RAW+JPEG pair, shown separately
entries[1] = { ...entries[1], path: entries[0].path.replace(".ARW", ".JPG"), filename: "IMG_00.JPG" };
entries[N - 1] = { ...entries[N - 1], remote: { assetId: "a", originalPath: "/x", localPath: null }, keywords: undefined } as ImageEntry;

// faces: what the backend says, after 400 ms
const FACES: PhotoFace[] = [
  { face: 1, x: 0.1, y: 0.1, w: 0.1, h: 0.1, person: 1, name: "Anna", state: "confirmed", confidence: 1 },
  { face: 2, x: 0.4, y: 0.1, w: 0.1, h: 0.1, person: 2, name: "Ben", state: "confirmed", confidence: 1 },
  { face: 3, x: 0.7, y: 0.1, w: 0.1, h: 0.1, person: null, name: null, state: "unassigned", confidence: 0 },
];
const reads: string[] = [];
setPeopleApi({ photoFaces: (path: string) => { reads.push(path); return new Promise((r) => setTimeout(() => r(path.endsWith("02.ARW") || path.endsWith("00.ARW") ? [] : FACES), 400)); } } as unknown as PeopleApi);
if (q.get("faces") !== "0") {
  setPeople({ status: { enabled: true, installed: true, eyes_available: true } as never });
  setEyeVerdicts([{ path: entries[3].path, state: "closed" }, { path: entries[4].path, state: "semi" }]);
}
if (q.get("plan") !== "0") {
  const d = (i: number, o: object) => [decisionKey(entries[i].path, 0), { path: entries[i].path, version: 0, status: "keep", best: false, group: null, proposed: "keep", finalStatus: null, reason: "unique", ...o }] as const;
  setCull({ plan: { session: {}, decisions: [] } as never, decisions: new Map([d(2, { best: true, group: 3, reason: "bestInGroup" }), d(3, { status: "reject", proposed: "reject", reason: "blurry" })]) as never });
}

const loader = new ThumbLoader((id) => entries.find((e) => e.imgid === id), () => 64 * 1024 * 1024);
const cellOf = (i: number) => document.querySelector<HTMLElement>(`.thumb[data-imgid="${entries[i].imgid}"]`)!;
const fire = (el: Element, type: string, init: object = {}) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerType: "mouse", ...init }));
let last: Element | null = null;
const h = {
  entries, reads,
  hover: (i: number) => { const el = cellOf(i); last = el.querySelector(".thumb-image")!; fire(last, "pointerover"); return el; },
  // React's onPointerLeave comes from a pointerout that goes to no element inside the grid
  leave: () => { if (last) fire(last, "pointerout", { relatedTarget: document.body }); },
  key: (k: string) => window.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true })),
  toggle: () => window.dispatchEvent(new Event("photo-card-toggle")),
};
(window as unknown as { __h: typeof h }).__h = h;

function Harness() {
  const partners = useMemo(() => new Map<number, ImageEntry[]>(), []);
  const [current] = useState<number | null>(entries[2].imgid);
  return (
    <div style={{ position: "fixed", inset: 0, display: "flex", flexDirection: "column" }}>
      <Filmstrip images={entries} partners={partners} pending={[]} empty="" current={current} loader={loader} height={150} grid={GRID}
                 gridSize={Number(q.get("size") ?? 150)} selection={new Set()} candidate={null} onPick={() => {}} onDouble={() => {}}
                 onOpenKnown={() => {}} onMenu={() => {}} onMeta={() => {}} onBackMenu={() => {}} />
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<Harness />);
if (q.get("test") === "1") {
  void runPhotoCardTest(h).then((r) => r, (e) => ({ ok: false, error: String(e?.stack ?? e) }))
    .then((r) => { const el = document.getElementById("card-report")!; el.textContent = JSON.stringify(r); el.dataset.done = "1"; });
}
