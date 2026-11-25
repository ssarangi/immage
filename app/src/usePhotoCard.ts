// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 the Immage authors

// The photo hover card's trigger and data (notes/grid-hover-card-spec.md): delegated pointer events on the grid or strip, a dwell,
// cancel on anything that starts another gesture, the I key, and the people read (one in flight, 200 photos remembered).
// Nothing here reads a file or calls `meta`: the entry already carries the EXIF and keywords.
import { createElement, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { PHOTO_CARD_ID, PhotoCard } from "./PhotoCard";
import { type ImageEntry, type Known, knownKey, pairPartners } from "./library";
import { badgeOf, decisionKey, reasonOf } from "./cullModel";
import { cullState, subscribeCull } from "./cullStore";
import { eyeOf } from "./eyesStore";
import { subscribeEyes } from "./eyesKnown";
import { isRemote } from "./immich";
import { loadHoverCard, loadHoverDelay } from "./Preferences";
import { peopleApi, peopleState, subscribePeople } from "./peopleStore";
import { COOL_MS, Lru, NO_DWELL, dwellStep, nearestDelay, type CardInput, type CardPeople, type Dwell, type DwellEvent, type Rect } from "./photoCardModel";

type Entry = ImageEntry | Known;
type Shown = { key: string; entry: Entry; rect: Rect; el: HTMLElement; input: Omit<CardInput, "plan" | "cull" | "eye" | "facesOn" | "people"> };

const peopleCache = new Lru<CardPeople>(200);
let cacheTick = -1;
let chain: Promise<unknown> = Promise.resolve();   // the one people read in flight; a later one waits its turn
let wanted: string | null = null;                  // the photo the card is for: an older read is skipped, not sent

const cacheKey = (e: Entry) => `${e.path}:${e.version ?? 0}`;
const facesActive = () => { const s = peopleState().status; return !!s && s.enabled && s.installed; };

// the people read for a photo: from the cache, or one read after any before it; null when it was dropped
function readPeople(e: Entry): Promise<CardPeople | null> {
  const tick = peopleState().tick;
  if (tick !== cacheTick) { peopleCache.clear(); cacheTick = tick; }
  const k = cacheKey(e), hit = peopleCache.get(k);
  if (hit) return Promise.resolve(hit);
  wanted = k;
  const run = chain.then(async () => {
    if (wanted !== k) return null;
    const faces = (await peopleApi().photoFaces(e.path)).filter((f) => f.state !== "rejected");
    const named = faces.filter((f) => f.name);
    const out: CardPeople = { names: [...new Set(named.map((f) => f.name!))], unnamed: faces.length - named.length, count: faces.length };
    if (cacheTick === peopleState().tick) peopleCache.set(k, out);
    return out;
  }).catch(() => null);
  chain = run;
  return run;
}

const ext = (n: string) => (n.match(/\.([^.]+)$/)?.[1] ?? "").toUpperCase();

export function usePhotoCard(images: readonly Entry[], partners: Map<number, ImageEntry[]>, grid: boolean, root: React.RefObject<HTMLElement | null>) {
  const [shown, setShown] = useState<Shown | null>(null);
  const [people, setPeople] = useState<{ key: string; data: CardPeople } | null>(null);
  const [, bump] = useState(0);
  const ds = useRef<Dwell>(NO_DWELL);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const cool = useRef<ReturnType<typeof setTimeout>>(undefined);
  const target = useRef<{ key: string; entry: Entry; el: HTMLElement } | null>(null);
  const src = useRef({ images, partners });
  src.current = { images, partners };
  // the lookups are built on first hover and again only when the photos change
  const index = useMemo(() => {
    const cache: { byId?: Map<string, Entry>; pairs?: Map<number, ImageEntry[]> } = {};
    return {
      find(el: HTMLElement): Entry | undefined {
        if (!cache.byId) cache.byId = new Map(images.map((i) => ["imgid" in i ? `i${i.imgid}` : `k${knownKey(i)}`, i]));
        const id = el.dataset.imgid, kn = el.dataset.known;
        return cache.byId.get(id ? `i${id}` : `k${kn}`);
      },
      // a raw's companions, and a companion's raw, whether or not they are stacked
      pairOf(e: ImageEntry): ImageEntry[] {
        cache.pairs ??= pairPartners(images.filter((i): i is ImageEntry => "imgid" in i));
        const own = cache.pairs.get(e.imgid);
        if (own) return own;
        for (const [rawId, list] of cache.pairs) if (list.some((p) => p.imgid === e.imgid)) return [images.find((i) => "imgid" in i && i.imgid === rawId) as ImageEntry];
        return [];
      },
    };
  }, [images]);

  const hide = useCallback(() => { setShown(null); }, []);
  const apply = useCallback((ev: DwellEvent) => {
    clearTimeout(timer.current);
    if (ev.type === "leave") { clearTimeout(cool.current); cool.current = setTimeout(() => apply({ type: "exit" }), COOL_MS); }
    else if (ev.type !== "fire") clearTimeout(cool.current);
    const before = ds.current;
    const { state, wait } = dwellStep(before, ev, nearestDelay(loadHoverDelay()));
    ds.current = state;
    if (wait !== null && state.hover) { const key = state.hover; timer.current = setTimeout(() => apply({ type: "fire", key }), wait); }
    if (state.shown === before.shown) return;
    const tg = target.current;
    if (state.shown === null || !tg || tg.key !== state.shown || !tg.el.isConnected) { setShown(null); return; }
    const entry = tg.entry, remote = isRemote(entry as ImageEntry);
    const base = "imgid" in entry && !remote ? index.pairOf(entry) : [];
    const stacked = "imgid" in entry && src.current.partners.has(entry.imgid);
    const r = tg.el.getBoundingClientRect();
    setShown({ key: state.shown, entry, el: tg.el, rect: { left: r.left, top: r.top, right: r.right, bottom: r.bottom },
      input: { entry, pair: base.length ? { names: base.map((p) => p.filename), stacked } : null,
        types: (stacked ? [entry, ...base] : [entry]).map((f) => ext(f.filename)).join("+") } });
  }, [index]);

  const enter = useCallback((el: HTMLElement | null) => {
    if (!el || !loadHoverCard()) { apply({ type: "leave" }); return; }
    const entry = index.find(el);
    if (!entry) { apply({ type: "leave" }); return; }
    const key = "imgid" in entry ? `i${entry.imgid}` : `k${knownKey(entry)}`;
    target.current = { key, entry, el };
    apply({ type: "enter", key });
  }, [apply, index]);

  // the people read, once a card is up for a local photo and Faces is on
  const sk = shown?.key;
  useEffect(() => {
    if (!shown || isRemote(shown.entry as ImageEntry) || !facesActive()) return;
    let live = true;
    const e = shown.entry;
    void readPeople(e).then((data) => { if (live && data) setPeople({ key: `${shown.key}:${cacheKey(e)}`, data }); });
    return () => { live = false; wanted = null; };
  }, [sk]); // eslint-disable-line react-hooks/exhaustive-deps
  // a card's cull and eye rows follow their stores; a faces change drops what was read
  useEffect(() => {
    if (!shown) return;
    const again = () => bump((n) => n + 1);
    const a = subscribeCull(again), b = subscribePeople(again), c = subscribeEyes(again);
    return () => { a(); b(); c(); };
  }, [sk]); // eslint-disable-line react-hooks/exhaustive-deps

  // the rest of the ways a card goes away, and the I key
  useEffect(() => {
    const off = () => apply({ type: "cancel" });
    const down = () => off();
    const key = (e: KeyboardEvent) => { if (!e.metaKey && !e.ctrlKey && !e.altKey && e.key.toLowerCase() !== "i" && e.key !== "Shift") off(); };
    const toggle = () => {
      const r = root.current;
      if (!r || !r.offsetParent) return;
      let el = target.current?.el;
      if (!el || !el.isConnected || !el.matches(":hover")) el = r.querySelector<HTMLElement>(".thumb.active") ?? undefined;
      const entry = el && index.find(el);
      if (!el || !entry) return;
      const k = "imgid" in entry ? `i${entry.imgid}` : `k${knownKey(entry)}`;
      target.current = { key: k, entry, el };
      apply({ type: "toggle", key: k });
    };
    window.addEventListener("pointerdown", down, true);
    window.addEventListener("wheel", off, { capture: true, passive: true });
    window.addEventListener("scroll", off, true);
    window.addEventListener("contextmenu", off, true);
    window.addEventListener("keydown", key, true);
    window.addEventListener("blur", off);
    window.addEventListener("photo-card-toggle", toggle);
    return () => {
      window.removeEventListener("pointerdown", down, true);
      window.removeEventListener("wheel", off, true);
      window.removeEventListener("scroll", off, true);
      window.removeEventListener("contextmenu", off, true);
      window.removeEventListener("keydown", key, true);
      window.removeEventListener("blur", off);
      window.removeEventListener("photo-card-toggle", toggle);
      clearTimeout(timer.current); clearTimeout(cool.current);
    };
  }, [apply, index, root]);

  // while it shows, the cell points at it
  useEffect(() => {
    if (!shown) return;
    shown.el.setAttribute("aria-describedby", PHOTO_CARD_ID);
    return () => shown.el.removeAttribute("aria-describedby");
  }, [shown]);
  // a cell that goes away takes its card with it
  useEffect(() => { if (shown && !shown.el.isConnected) hide(); });

  const handlers = {
    onPointerOver: (e: React.PointerEvent<HTMLElement>) => {
      if (e.pointerType === "touch" || e.buttons) return;
      const cell = (e.target as Element).closest<HTMLElement>(".thumb[data-imgid], .thumb[data-known]");
      // the foot (reject, stars, labels) is the cell's own control, and the gaps and ghost cells have nothing to say
      if (!cell || (e.target as Element).closest(".thumb-foot")) { apply({ type: "leave" }); return; }
      if (cell === target.current?.el && ds.current.hover) return;
      enter(cell);
    },
    onPointerLeave: () => apply({ type: "leave" }),
  };

  const open = shown && document.querySelector('[aria-modal="true"], dialog[open]') === null ? shown : null;
  const input: CardInput | null = open ? {
    ...open.input, facesOn: facesActive() && !isRemote(open.entry as ImageEntry),
    plan: cullState().plan !== null,
    cull: (() => { const d = cullState().decisions.get(decisionKey(open.entry.path, open.entry.version)); return d ? { badge: badgeOf(d), group: d.group, reason: reasonOf(d) } : null; })(),
    eye: facesActive() ? (eyeOf(open.entry.path) as CardInput["eye"]) ?? null : null,
    people: people && people.key === `${open.key}:${cacheKey(open.entry)}` ? people.data : undefined,
  } : null;
  const node = open && input ? createElement(PhotoCard, { input, rect: open.rect, mode: grid ? "side" : "above" }) : null;
  return { handlers, node, shownKey: open?.key ?? null };
}
