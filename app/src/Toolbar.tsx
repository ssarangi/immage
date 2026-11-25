// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 the Immage authors
import { useEyesOn } from "./eyesStore";
import { useFacesOn } from "./peopleStore";
import type { ViewMode } from "./ViewTabs";
import { BanIcon, FilterIcon, MagnifierIcon, PanelIcon, ResetIcon, SlidersIcon, StarIcon, WandIcon } from "./icons";
import { effectiveFilter, clearAll, findCount, serverPickers, setStars, withFilter, type FindState } from "./findModel";
import { LABEL_COLORS } from "./library";
import { Layout, PanelKey } from "./layoutPrefs";
import { ChevronDown } from "lucide-react";
import { keys } from "./keys";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { LabelsMenu, MoreFiltersMenu, OverflowMenu, StarsMenu } from "./ToolbarMenus";
import { type Zoom } from "./zoom";
import { formatNumber, t } from "./i18n";

const LABEL_NAMES = ["red", "yellow", "green", "blue", "purple"];

// a drag handle between panels. `invert` for a panel that grows as the
// handle moves left or up (the right panel, the filmstrip)
export function Splitter({ axis, value, min, max, invert, hidden, onChange }: {
  axis: "x" | "y"; value: number; min: number; max: number; invert?: boolean; hidden?: boolean;
  onChange: (v: number) => void;
}) {
  const start = useRef<{ pos: number; value: number } | null>(null);
  return (
    <div className={`splitter ${axis}${hidden ? " off" : ""}`}
         onPointerDown={(e) => {
           (e.target as HTMLElement).setPointerCapture(e.pointerId);
           start.current = { pos: axis === "x" ? e.clientX : e.clientY, value };
         }}
         onPointerMove={(e) => {
           const s = start.current;
           if (!s) return;
           const d = (axis === "x" ? e.clientX : e.clientY) - s.pos;
           onChange(Math.round(Math.min(max, Math.max(min, s.value + (invert ? -d : d)))));
         }}
         onPointerUp={() => { start.current = null; }} />
  );
}

// everything back to the image's defaults, as one undo step
export function ResetAll({ disabled, onReset }: { disabled: boolean; onReset: () => void }) {
  return (
    <button className="tool" disabled={disabled} onClick={onReset} aria-label={t("library.toolbar.reset")}
            title={keys(t("library.toolbar.resetHint"))}>
      <ResetIcon />
    </button>
  );
}

// the zoom bar: Fit rests in the middle, zooming in to 400% to the right
// and out to a quarter of Fit to the left, evenly in ratio; near the middle
// it snaps to Fit, and a double-click goes between Fit and 100%
export const ZOOM_MAX = 4;
export const ZOOM_OUT = 4;
export function ZoomBar({ disabled, register, onZoom, onToggle, fit }: {
  disabled: boolean;
  register: (show: (z: number, isFit: boolean) => void) => void;
  onZoom: (z: Zoom) => void; onToggle: () => void; fit: () => number;
}) {
  const range = useRef<HTMLInputElement>(null);
  const label = useRef<HTMLSpanElement>(null);
  const fitRef = useRef(fit);
  fitRef.current = fit;
  const toPos = (z: number) => {
    const f = fitRef.current();
    if (z >= f) return f >= ZOOM_MAX ? 0 : (1000 * Math.log(z / f)) / Math.log(ZOOM_MAX / f);
    return Math.max(-1000, (1000 * Math.log(z / f)) / Math.log(ZOOM_OUT));
  };
  useEffect(() => register((z, isFit) => {
    if (range.current) range.current.value = String(isFit ? 0 : toPos(z));
    if (label.current) label.current.textContent = isFit ? t("library.toolbar.fit") : `${Math.round(z * 100)}%`;
  }), []);
  return (
    <div className="tool-group zoom-bar" title={t("library.toolbar.zoomHint")} onDoubleClick={onToggle}>
      <input ref={range} type="range" min={-1000} max={1000} step={1} defaultValue={0} disabled={disabled}
             aria-label={t("library.toolbar.zoomHint")}
             onChange={(e) => {
               const p = Number(e.target.value), f = fit();
               onZoom(Math.abs(p) < 25 ? "fit" : p > 0 ? f * (ZOOM_MAX / f) ** (p / 1000) : f * ZOOM_OUT ** (p / 1000));
             }} />
      <span ref={label} className="zoom-label">{t("library.toolbar.fit")}</span>
    </div>
  );
}

// the zoom bar in grid view sets the thumbnails' size instead, from the
// smallest at the left to the largest at the right, evenly in ratio; the
// label is the size against the default, and a double-click goes back to it
export function GridZoomBar({ size, min, max, standard, onSize }: {
  size: number; min: number; max: number; standard: number; onSize: (v: number) => void;
}) {
  const pos = (1000 * Math.log(size / min)) / Math.log(max / min);
  return (
    <div className="tool-group zoom-bar" title={t("library.toolbar.thumbnailHint")} onDoubleClick={() => onSize(standard)}>
      <input type="range" min={0} max={1000} step={1} value={Math.round(pos)} aria-label={t("library.toolbar.thumbnailSize")}
             onChange={(e) => onSize(min * (max / min) ** (Number(e.target.value) / 1000))} />
      <span className="zoom-label">{`${Math.round((size / standard) * 100)}%`}</span>
    </div>
  );
}

// the bar under the filmstrip: rate and reject the open image, filter the
// folder, and show or hide the side panels and the filmstrip
export function Toolbar({ find, immichAvailable, onFind, findOpen, onToggleFind, onFindMenu, savedMenu,
                   layout, zoomBar, viewTools, onLayout, ref, pin, view, review, onReview, rightPanel, stackPairs, onStackPairs }: {
  stackPairs: boolean;                      // a raw's JPEG or HEIF companions stack behind it (the setting Preferences also shows)
  onStackPairs: (on: boolean) => void;
  ref: React.RefObject<HTMLDivElement | null>;
  viewTools: React.ReactNode;               // undo, redo, before/after, compare
  view: ViewMode;                           // the current view (switched by the tabs in the top strip): the Loupe and Auto Cull act in the last two
  review: { count: number } | null;         // an Auto Cull plan waits: its photos to reject
  onReview: () => void;                     // opens the Cull panel on that plan
  pin: React.ReactNode;
  find: FindState;                          // what is searched and filtered: the stars, flags and labels set it
  immichAvailable: boolean;
  onFind: (next: FindState, now?: boolean) => void;
  findOpen: boolean;
  onToggleFind: () => void;                 // opens Grid, shows Find and focuses the search box
  onFindMenu?: (e: React.MouseEvent) => void; // right-click on Find while search results show
  savedMenu: (button: React.ReactNode) => React.ReactNode;   // the Saved menu, with its button drawn here
  layout: Layout; zoomBar: React.ReactNode;
  rightPanel: "right" | "find";
  onLayout: (k: PanelKey) => void;
}) {
  const f = find.filter;
  const grid = view !== "edit";
  // an Immich-only search has no reject flag or labels, and the stars set the server's
  const remote = serverPickers(find.search, immichAvailable);
  const stars = f.minRating || find.search.minRating;
  const count = findCount(find, immichAvailable, useFacesOn(), useEyesOn());
  const ef = effectiveFilter(find, immichAvailable);
  const filtering = count > 0 || ef.minRating > 0 || ef.rejected !== "all" || ef.edited !== "all" || ef.labels !== 0 || ef.unlabeled;
  // what the reject filter now shows, said for a moment above it
  // (fixed to the window: the toolbar scrolls, and would clip it)
  const [note, setNote] = useState<{ text: string; x: number; y: number } | null>(null);
  const noteTimer = useRef(0);
  useEffect(() => () => window.clearTimeout(noteTimer.current), []);
  const say = (text: string, e: React.MouseEvent<HTMLButtonElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    setNote({ text, x: r.left + r.width / 2, y: r.top });
    window.clearTimeout(noteTimer.current);
    noteTimer.current = window.setTimeout(() => setNote(null), 1600);
  };
  const clearFilters = (e: React.MouseEvent<HTMLButtonElement>) => {
    onFind(clearAll(find), true);
    say(t("library.toolbar.filtersCleared"), e);
  };
  const cycleRejected = (e?: React.MouseEvent<HTMLButtonElement>) => {
    const next = f.rejected === "all" ? "hide" : f.rejected === "hide" ? "only" : "all";
    onFind(withFilter(find, { ...f, rejected: next }), true);
    if (e) say(t(next === "all" ? "library.toolbar.showAll" : next === "hide" ? "library.toolbar.hideRejected" : "library.toolbar.onlyRejected"), e);
  };
  const cycleEdited = (e?: React.MouseEvent<HTMLButtonElement>) => {
    const next = f.edited === "all" ? "edited" : f.edited === "edited" ? "unedited" : "all";
    onFind(withFilter(find, { ...f, edited: next }), true);
    if (e) say(t(next === "all" ? "library.toolbar.showAll" : next === "edited" ? "library.toolbar.onlyEdited" : "library.toolbar.onlyUnedited"), e);
  };
  // one tab stop for the whole bar: the control last used, or the first, takes it, and the arrow
  // keys move along the bar. Only what is laid out counts (a narrow column hides some controls), so
  // it is worked out again when the bar's size changes. The zoom slider keeps its own tab stop: it
  // needs the arrow keys itself
  const bar = useRef<HTMLDivElement | null>(null);
  const setRef = (el: HTMLDivElement | null) => { bar.current = el; if (typeof ref === "function") (ref as (e: HTMLDivElement | null) => void)(el); else if (ref) ref.current = el; };
  const active = useRef<HTMLElement | null>(null);
  const stops = () => [...(bar.current?.querySelectorAll<HTMLElement>("button:not(:disabled)") ?? [])].filter((e) => e.getClientRects().length > 0);
  const apply = () => {
    const all = stops();
    if (!active.current || !all.includes(active.current)) active.current = all[0] ?? null;
    for (const e of all) e.tabIndex = e === active.current ? 0 : -1;
  };
  useLayoutEffect(() => {
    apply();
    const el = bar.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(apply);
    ro.observe(el);
    return () => ro.disconnect();
  });
  const onFocus = (e: React.FocusEvent) => {
    const t = e.target as HTMLElement;
    if (t instanceof HTMLButtonElement && bar.current?.contains(t) && t.tabIndex !== -2) { active.current = t; apply(); }
  };
  const onKeyDown = (e: React.KeyboardEvent) => {
    const target = e.target as HTMLElement;
    if (!bar.current?.contains(target) || !(target instanceof HTMLButtonElement)) return;   // portaled menus and the slider keep their keys
    const rtl = getComputedStyle(bar.current).direction === "rtl";
    const all = stops();
    const i = all.indexOf(target);
    let to = -1;
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") to = i + ((e.key === "ArrowRight") !== rtl ? 1 : -1);
    else if (e.key === "Home") to = 0;
    else if (e.key === "End") to = all.length - 1;
    else return;
    if (to < 0 || to >= all.length || i < 0) { e.preventDefault(); return; }
    e.preventDefault();
    const next = all[to];
    next.focus();
  };
  const rejectTitle = t(f.rejected === "all" ? "library.toolbar.hideRejected" : f.rejected === "hide" ? "library.toolbar.rejectedHidden" : "library.toolbar.onlyRejected");
  const editedTitle = t(f.edited === "all" ? "library.toolbar.onlyEdited" : f.edited === "edited" ? "library.toolbar.editedOnly" : "library.toolbar.onlyUnedited");
  const toggleLabel = (k: number) => onFind(withFilter(find, { ...f, labels: f.labels ^ (1 << k) }), true);
  const toggleUnlabeled = () => onFind(withFilter(find, { ...f, unlabeled: !f.unlabeled }), true);
  const loupe = (
        <button className="tool culling-open" title={t("library.toolbar.culling")} aria-label={t("library.toolbar.culling")}
                aria-disabled={!grid || undefined}
                onClick={() => { if (grid) window.dispatchEvent(new CustomEvent("grid-culling-open", { detail: {} })); }}><MagnifierIcon /></button>
  );
  const stackToggle = (
        <button className={`tool stack-pairs${stackPairs ? " on" : ""}`} role="switch" aria-checked={stackPairs} aria-label={t("library.toolbar.stackPairs")}
                title={t(stackPairs ? "library.toolbar.stackPairsOn" : "library.toolbar.stackPairsOff")}
                onClick={() => onStackPairs(!stackPairs)}>
          <span>{t("library.toolbar.stackLabel")}</span><span className="sw" aria-hidden /><span className="state" aria-hidden>{t(stackPairs ? "library.toolbar.stackOn" : "library.toolbar.stackOff")}</span>
        </button>
  );
  const leftToggle = (
        <button className={`tool panel-left${layout.left ? " on" : ""}`} title={t("library.toolbar.libraryPanel")} aria-label={t("library.toolbar.libraryPanel")}
                aria-pressed={layout.left} onClick={() => onLayout("left")}><PanelIcon side="left" /></button>
  );
  const stripToggle = (
        <button className={`tool panel-strip${layout.strip ? " on" : ""}`} title={t("library.toolbar.filmstripLabel")} aria-label={t("library.toolbar.filmstripLabel")}
                aria-pressed={layout.strip} onClick={() => onLayout("strip")}><PanelIcon side="bottom" /></button>
  );
  const hidden = (sel: string) => { const el = bar.current?.querySelector(sel); return !!el && el.getClientRects().length === 0; };
  const cullName = review ? t("cull.toolbar.reviewName", { count: review.count }) : t("cull.toolbar.title");
  return (
    <div className="toolbar" ref={setRef} role="toolbar" aria-label={t("library.toolbar.label")} aria-orientation="horizontal"
         onKeyDown={onKeyDown} onFocusCapture={onFocus}>
      <div className={`tool-group filter${filtering ? " active" : ""}`}>
        <button className={`tool${filtering ? " on" : ""}`} aria-label={filtering ? t("library.toolbar.clearFilters") : t("library.toolbar.noFilters")}
                title={filtering ? t("library.toolbar.clearFilters") : t("library.toolbar.noFilters")}
                onClick={clearFilters}><FilterIcon /></button>
        <span className="inline-stars">
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} className="tool" title={t("library.toolbar.starsAndUp", { count: n })}
                  aria-label={t("library.toolbar.starsAndUp", { count: n })} aria-pressed={stars === n}
                  onClick={() => onFind(setStars(find, stars === n ? 0 : n), true)}>
            <StarIcon filled={stars >= n} />
          </button>
        ))}
        </span>
        <StarsMenu stars={stars} onStars={(n) => onFind(setStars(find, n), true)} />
        {!remote && <>
        <span className="inline-more">
        <span className="sep" />
        {/* all, then without the rejected, then only them (to delete) */}
        <button className={`tool${f.rejected === "hide" ? " on" : f.rejected === "only" ? " on only-rejected" : ""}`}
                title={rejectTitle} aria-label={rejectTitle} aria-pressed={f.rejected !== "all"} onClick={cycleRejected}>
          <BanIcon />
          {note && <span className="filter-note" key={note.text} style={{ left: note.x, top: note.y }}>{note.text}</span>}
        </button>
        {/* all, then the edited, then the ones still untouched */}
        <button className={`tool${f.edited === "edited" ? " on" : f.edited === "unedited" ? " on only-unedited" : ""}`}
                title={editedTitle} aria-label={editedTitle} aria-pressed={f.edited !== "all"} onClick={cycleEdited}>
          <SlidersIcon />
        </button>
        </span>
        <span className="inline-labels">
        <span className="sep" />
        {LABEL_COLORS.map((c, k) => {
          const name = t("library.toolbar.labelNamed", { color: t(`library.menu.label-${LABEL_NAMES[k]}`) });
          return (
            <button key={c} className={`swatch${f.labels & (1 << k) ? " on" : ""}`} style={{ background: c }}
                    title={name} aria-label={name} aria-pressed={!!(f.labels & (1 << k))} onClick={() => toggleLabel(k)} />
          );
        })}
        <button className={`swatch${f.unlabeled ? " on" : ""}`} style={{ background: "#9ca3af" }}
                title={t("library.toolbar.withoutLabel")} aria-label={t("library.toolbar.withoutLabel")} aria-pressed={f.unlabeled}
                onClick={toggleUnlabeled} />
        </span>
        {/* in a narrow column these stand in for the rows above (styles.css, @container center) */}
        <MoreFiltersMenu rejected={f.rejected !== "all"} edited={f.edited !== "all"} rejectedTitle={rejectTitle} editedTitle={editedTitle}
                         onRejected={() => cycleRejected()} onEdited={() => cycleEdited()} />
        <LabelsMenu labels={f.labels} unlabeled={f.unlabeled} onLabel={toggleLabel} onUnlabeled={toggleUnlabeled} />
        </>}
        <span className="sep" />
        {/* Find and its saved filters, as a split button */}
        <div className="find-split">
          <button className={`tool find-button${count > 0 ? " on" : ""}${findOpen ? " open" : ""}`} data-tour="find"
                  aria-expanded={findOpen} title={t("library.find.title")} onClick={onToggleFind} onContextMenu={onFindMenu}>
            {count > 0 ? t("library.find.titleCount", { count }) : t("library.find.title")}
          </button>
          <span className="find-saved">{savedMenu(<ChevronDown size={12} strokeWidth={1.8} />)}</span>
        </div>
        {filtering && (
          <button className="tool clear-filters" title={t("library.toolbar.showEveryPhoto")} onClick={clearFilters}>{t("library.filters.clear")}</button>
        )}
      </div>

      {zoomBar}
      {/* down here rather than over the photo, where they covered the crop
          handles and whatever was being edited in that corner */}
      <div className="tool-group view-tools">
        {viewTools}
      </div>
      {/* in a narrow column the view tools and the pin move in here */}
      <OverflowMenu render={() => <>
        {hidden(".view-tools") && viewTools}
        {hidden(".inline-pin > *") && pin}
        {hidden(".panel-left") && leftToggle}
        {hidden(".panel-strip") && stripToggle}
        {hidden(".culling-open") && loupe}
        {hidden(".stack-pairs") && stackToggle}
      </>} />
      <span className="sep" role="separator" aria-orientation="vertical" />
      {/* what the grid's photos are looked at and judged with. Laid out in Edit too, switched off, so the
          bar does not change when the view does */}
      <div className="tool-group stack">{stackToggle}</div>
      <span className="sep" role="separator" aria-orientation="vertical" />
      <div className="tool-group review">
        {loupe}
        {/* an action that opens a dialog, so a pill with an ellipsis: it is the Cull panel's review once a plan exists.
            Both labels are laid out, one hidden, so the pill keeps its width through the change */}
        <button className={`tool pill cull-open${review ? " review" : ""}${view === "scenes" ? " scenes" : ""}`}
                title={review ? t("cull.toolbar.reviewTitle") : t("cull.toolbar.title")} aria-label={cullName}
                aria-disabled={!grid || undefined}
                onClick={() => { if (!grid) return; if (review) onReview(); else window.dispatchEvent(new CustomEvent("auto-cull-open")); }}>
          <WandIcon />
          <span className="pill-label">
            <span className={review ? "off" : undefined} aria-hidden>{t("cull.toolbar.button")}</span>
            <span className={review ? undefined : "off"} aria-hidden>{t("cull.toolbar.review")}</span>
          </span>
          <span className={`pill-count${review ? "" : " off"}`} aria-hidden>{formatNumber(review?.count ?? 0)}</span>
        </button>
      </div>
      <span className="sep" role="separator" aria-orientation="vertical" />
      <div className="tool-group panels">
        {leftToggle}
        {stripToggle}
        <button className={`tool${layout[rightPanel] ? " on" : ""}`} data-panel-toggle={rightPanel}
                title={t(rightPanel === "find" ? "library.toolbar.findPanel" : "library.toolbar.adjustmentsPanel")}
                aria-label={t(rightPanel === "find" ? "library.toolbar.findPanel" : "library.toolbar.adjustmentsPanel")}
                aria-pressed={layout[rightPanel]} onClick={() => onLayout(rightPanel)}>
          <PanelIcon side="right" />
        </button>
        {/* the filmstrip's pin, after the panel switches rather than among them */}
        <span className="inline-pin">{pin}</span>
      </div>
    </div>
  );
}
