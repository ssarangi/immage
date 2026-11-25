// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 the Immage authors

// The Catalog tab of Statistics: what the Catalog database holds and how far each analysis has got. Every box has
// a fixed height and every number a fixed-width slot, so a live refresh swaps values in place and moves nothing
// (verify/catalog-stats-shift.test.mjs). Unknown values are an em dash, a switched-off analysis says "Off".
// It reads only the reply of `catalog_stats`; there is no button here that scans, reads or probes anything.
import { useMemo, useRef, useState } from "react";
import type { CatalogStats, StatsPipeline, StatsSource } from "../bindings";
import { formatDate, formatNumber, language, t } from "../i18n";
import {
  NO_STATS, PIPELINES, classShares, coverage, health, monthBars, pageState, pipelineMode, rangeOf, segments, sourceCoverage, sourceOffline, yearBars,
  type Issue, type PipelineId,
} from "../statsCatalog";
import { monthName, nf, pct0 } from "../statsFormat";
import { Seg } from "./Controls";
import { CoverageBar, CoverageLegend } from "./CoverageBar";
import { FirstRun } from "./FirstRun";

const DASH = "—";
const ROW = 40;
const WINDOW_AT = 50;
const VISIBLE_ROWS = 12;

const sizeText = (n: number) => {
  const units = ["B", "KB", "MB", "GB", "TB"];
  let u = 0;
  while (n >= 1000 && u < units.length - 1) { n /= 1000; u++; }
  return `${formatNumber(n, { maximumFractionDigits: n < 10 && u ? 1 : 0 })} ${units[u]}`;
};
const dateText = (sec: number) => formatDate(sec * 1000, { dateStyle: "medium" });
const ago = (sec: number) => {
  const d = sec - Date.now() / 1000;
  const f = new Intl.RelativeTimeFormat(language, { numeric: "auto" });
  const a = Math.abs(d);
  if (a < 60) return f.format(0, "second");
  if (a < 3600) return f.format(Math.round(d / 60), "minute");
  if (a < 86400) return f.format(Math.round(d / 3600), "hour");
  return f.format(Math.round(d / 86400), "day");
};

/** a number, or the dash while it is not known: the slot keeps its width either way */
function Num({ n, show = true }: { n: number | null; show?: boolean }) {
  return <span className="st-cat-num">{show && n !== null ? nf(n) : DASH}</span>;
}

function Head({ s, unknown, issues, onHealth }: { s: CatalogStats; unknown: boolean; issues: number; onHealth(): void }) {
  const last = s.sources.map((x) => x.last_scan).filter((x): x is number => x !== null).reduce((a, b) => Math.max(a, b), 0);
  return (
    <div className="st-cat-head" data-fixed="head" role="group" aria-label={t("stats.cat.head.label")}>
      <div><span className="st-cat-k">{t("stats.cat.head.photos")}</span><b><Num n={s.totals.photos} show={!unknown || s.totals.photos > 0} /></b></div>
      <div><span className="st-cat-k">{t("stats.cat.head.sources")}</span>
        <b><Num n={s.totals.sources} show={!unknown} /></b>
        <span className="st-cat-s">{unknown ? DASH : t("stats.cat.head.sourcesSub", { online: nf(s.totals.online), offline: nf(s.totals.offline) })}</span></div>
      <div><span className="st-cat-k">{t("stats.cat.head.lastScan")}</span>
        <b className="st-cat-text">{unknown ? DASH : last ? ago(last) : t("stats.cat.head.never")}</b></div>
      <div><span className="st-cat-k">{t("stats.cat.head.size")}</span><b className="st-cat-text">{unknown ? DASH : sizeText(s.db_bytes)}</b></div>
      <button type="button" className={`st-cat-chip${issues ? " warn" : ""}`} onClick={onHealth} disabled={unknown}>
        <span className="st-cat-k">{t("stats.cat.head.health")}</span>
        <b className="st-cat-text">{unknown ? DASH : issues ? t("stats.cat.head.issues", { n: issues, count: nf(issues) }) : t("stats.cat.head.ok")}</b>
      </button>
    </div>
  );
}

function TimeCard({ s, unknown }: { s: CatalogStats; unknown: boolean }) {
  const [mode, setMode] = useState<"years" | "months">("years");
  const tm = s.time;
  const bars = useMemo(() => (mode === "years" ? yearBars(tm) : monthBars(tm)), [mode, tm]);
  const range = rangeOf(tm);
  const md = s.pipelines.metadata;
  const reading = unknown && md.known && md.total > 0;
  const ym = (x: { year: number; month: number }) => `${monthName(x.month, "short")} ${x.year}`;
  const top = bars.reduce((a, b) => (b.n > a.n ? b : a), bars[0]);
  const labelOf = (b: { label: number; month: number }) => (b.month ? `${monthName(b.month, "short")} ${b.label}` : String(b.label));
  const W = 600, H = 120, gap = 3;
  const bw = bars.length ? Math.max(2, (W - gap * (bars.length - 1)) / bars.length) : 0;
  const first = bars[0], last = bars[bars.length - 1];
  return (
    <section className="st-card st-cat-time" data-fixed="time" aria-labelledby="st-cat-time-h">
      <div className="st-card-head">
        <div>
          <h3 id="st-cat-time-h">{t("stats.cat.time.title")}</h3>
          <p className="st-sub">{reading ? t("stats.cat.time.reading", { done: nf(md.done), total: nf(md.total) })
            : range ? t("stats.cat.time.range", { from: ym(range.from), to: ym(range.to) }) : unknown ? DASH : t("stats.cat.time.none")}</p>
        </div>
        <Seg<"years" | "months"> value={mode} label={t("stats.cat.time.switch")} onChange={setMode}
             options={[{ id: "years", label: t("stats.cat.time.years") }, { id: "months", label: t("stats.cat.time.months") }]} />
      </div>
      <svg className="st-cat-chart" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" height={H}
           aria-label={`${t(mode === "years" ? "stats.cat.time.chartYears" : "stats.cat.time.chartMonths")}${top && top.n ? `. ${t("stats.cat.time.busiest", { label: labelOf(top), n: top.n, count: nf(top.n) })}` : ""}`}>
        <line x1="0" x2={W} y1={H - 0.5} y2={H - 0.5} className="st-cat-axis" />
        {bars.map((b, i) => (
          <rect key={b.key} x={i * (bw + gap)} width={bw} y={H - Math.max(b.h * (H - 6), b.n ? 2 : 1)} height={Math.max(b.h * (H - 6), b.n ? 2 : 1)}
                className={b.n ? "st-cat-bar" : "st-cat-stub"}><title>{`${labelOf(b)}: ${nf(b.n)}`}</title></rect>
        ))}
      </svg>
      <div className="st-cat-axisrow" aria-hidden="true"><span>{first ? labelOf(first) : ""}</span><span>{top && top.n ? t("stats.cat.time.peak", { label: labelOf(top), n: nf(top.n) }) : ""}</span><span>{last ? labelOf(last) : ""}</span></div>
      <div className="st-cat-notes">
        <p>{unknown ? DASH : tm.undated > 0 ? t("stats.cat.time.undated", { n: tm.undated, count: nf(tm.undated) }) : t("stats.cat.time.allDated")}</p>
        <p>{!unknown && tm.odd_dates > 0 ? t("stats.cat.time.odd", { n: tm.odd_dates, count: nf(tm.odd_dates) }) : " "}</p>
      </div>
      <div className="st-cat-added">
        <span>{t("stats.cat.time.added7")}<b className="st-cat-num">{unknown ? DASH : nf(tm.added_7d)}</b></span>
        <span>{t("stats.cat.time.added30")}<b className="st-cat-num">{unknown ? DASH : nf(tm.added_30d)}</b></span>
      </div>
    </section>
  );
}

function PipelineRow({ id, p }: { id: PipelineId; p: StatsPipeline }) {
  const mode = pipelineMode(p);
  const name = t(`stats.cat.pipe.${id}`);
  const parts = segments(p);
  const cov = coverage(p);
  const sub = id === "faces" && mode === "ready" && p.confirmed !== null && p.unreviewed !== null
    ? t("stats.cat.pipe.facesDetail", { confirmed: nf(p.confirmed), unreviewed: nf(p.unreviewed) })
    : mode === "off" && id !== "metadata" && id !== "thumbnails" ? t("stats.cat.pipe.offHint") : t(`stats.cat.pipe.${id}.sub`);
  const label = mode === "ready" ? t("stats.cat.pipe.aria", { name, done: nf(p.done), total: nf(p.total) }) : mode === "off" ? `${name}: ${t("stats.cat.off")}` : `${name}: ${DASH}`;
  const counts = parts.filter((x) => x.n > 0 && x.id !== "done");
  return (
    <li className="st-cat-pipe" data-fixed={`pipe-${id}`} data-mode={mode}>
      <div className="st-cat-pipe-name"><b>{name}</b><span>{sub}</span></div>
      <div className="st-cat-pipe-bar">
        <CoverageBar parts={parts} label={label} unknown={mode !== "ready"} />
        <div className="st-cat-pipe-counts">
          {mode === "off" ? t("stats.cat.off") : mode === "unknown" ? DASH : <>
            <span><i className="st-cs-done" aria-hidden="true" />{t("stats.cat.seg.count.done", { count: nf(p.done) })}</span>
            {counts.map((x) => <span key={x.id}><i className={`st-cs-${x.id}`} aria-hidden="true" />{t(`stats.cat.seg.count.${x.id}`, { count: nf(x.n) })}</span>)}
          </>}
        </div>
      </div>
      <div className="st-cat-pct">{mode === "ready" && cov !== null ? pct0(cov) : mode === "off" ? t("stats.cat.off") : DASH}</div>
    </li>
  );
}

function Pipelines({ s }: { s: CatalogStats }) {
  return (
    <section className="st-card st-cat-pipes" data-fixed="pipes" aria-labelledby="st-cat-pipes-h">
      <div className="st-card-head"><h3 id="st-cat-pipes-h">{t("stats.cat.pipes.title")}</h3><CoverageLegend /></div>
      <ul className="st-cat-pipelist">{PIPELINES.map((id) => <PipelineRow key={id} id={id} p={s.pipelines[id]} />)}</ul>
    </section>
  );
}

function MiniCov({ value, label }: { value: number | null; label: string }) {
  return (
    <span className="st-cat-mini" role="img" aria-label={`${label}: ${value === null ? DASH : pct0(value)}`}>
      <span className="st-cat-mini-track"><i style={{ transform: `scaleX(${value ?? 0})` }} /></span>
      <span className="st-cat-mini-n">{value === null ? DASH : pct0(value)}</span>
    </span>
  );
}

function SourceRow({ src }: { src: StatsSource }) {
  const off = sourceOffline(src) || !src.enabled;
  const sh = classShares(src.raw, src.jpeg, src.other);
  const cov = sourceCoverage(src);
  return (
    <div className={`st-cat-src${off ? " off" : ""}`} role="row" data-source={src.id} style={{ height: ROW }}>
      <span role="cell" className="st-cat-src-name" title={src.name}><b>{src.name}</b><em>{t(`stats.cat.kind.${src.kind === "nas" || src.kind === "drive" ? src.kind : "local"}`)}</em></span>
      <span role="cell">{src.enabled ? t(`stats.cat.state.${src.state === "asleep" || src.state === "offline" ? src.state : "online"}`) : t("stats.cat.state.disabled")}</span>
      <span role="cell" className="r"><Num n={src.photos} /></span>
      <span role="cell" className="r">{sizeText(src.bytes)}</span>
      <span role="cell" title={t("stats.cat.src.shares", { raw: sh.raw, jpeg: sh.jpeg })}>{src.photos ? `${sh.raw}% / ${sh.jpeg}%` : DASH}</span>
      <span role="cell" className="st-cat-src-scan">
        {off && src.as_of ? t("stats.cat.src.asOf", { date: dateText(src.as_of) }) : src.last_scan ? dateText(src.last_scan) : t("stats.cat.src.never")}
      </span>
      <span role="cell"><MiniCov value={cov.metadata} label={t("stats.cat.src.meta")} /></span>
      <span role="cell"><MiniCov value={cov.faces} label={t("stats.cat.src.faces")} /></span>
    </div>
  );
}

function Sources({ list }: { list: StatsSource[] }) {
  const box = useRef<HTMLDivElement>(null);
  const [top, setTop] = useState(0);
  const windowed = list.length > WINDOW_AT;
  const from = windowed ? Math.max(0, Math.floor(top / ROW) - 4) : 0;
  const to = windowed ? Math.min(list.length, from + VISIBLE_ROWS + 8) : list.length;
  return (
    <section className="st-card st-cat-sources" data-fixed="sources" aria-labelledby="st-cat-src-h">
      <h3 id="st-cat-src-h">{t("stats.cat.src.title")}</h3>
      <div role="table" aria-label={t("stats.cat.src.title")} aria-rowcount={list.length + 1}>
        <div className="st-cat-src head" role="row" style={{ height: 28 }}>
          {["name", "state", "photos", "size", "types", "scan", "meta", "faces"].map((k, i) => <span key={k} role="columnheader" className={i === 2 || i === 3 ? "r" : ""}>{t(`stats.cat.src.col.${k}`)}</span>)}
        </div>
        <div className="st-cat-src-body" ref={box} style={{ minHeight: ROW * 3, maxHeight: ROW * VISIBLE_ROWS }} onScroll={windowed ? (e) => setTop(e.currentTarget.scrollTop) : undefined}>
          {windowed && <div style={{ height: from * ROW }} aria-hidden="true" />}
          {list.slice(from, to).map((s) => <SourceRow key={s.id} src={s} />)}
          {windowed && <div style={{ height: (list.length - to) * ROW }} aria-hidden="true" />}
        </div>
      </div>
    </section>
  );
}

const TYPE_ROWS = 8;
function Types({ s, unknown }: { s: CatalogStats; unknown: boolean }) {
  const rows = s.types.slice(0, TYPE_ROWS);
  const top = Math.max(1, ...rows.map((r) => r.photos));
  return (
    <section className="st-card st-cat-types" data-fixed="types" aria-labelledby="st-cat-types-h">
      <h3 id="st-cat-types-h">{t("stats.cat.types.title")}</h3>
      <ul className="st-cat-typelist" style={{ height: TYPE_ROWS * 28 }}>
        {rows.map((r) => {
          const cls = r.class === "raw" || r.class === "jpeg" ? r.class : "other";
          return (
            <li key={r.ext} style={{ height: 28 }} aria-label={t("stats.cat.types.row", { ext: r.ext.toUpperCase(), n: r.photos, count: nf(r.photos), size: sizeText(r.bytes) })}>
              <span className="st-cat-ext">{r.ext.toUpperCase()}</span>
              <span className={`st-cat-class ${cls}`}>{t(`stats.cat.types.${cls}`)}</span>
              <span className="st-cat-typebar"><i className={`st-cat-t-${cls}`} style={{ transform: `scaleX(${r.photos / top})` }} /></span>
              <span className="st-cat-num">{nf(r.photos)}</span>
              <span className="st-cat-size">{sizeText(r.bytes)}</span>
            </li>
          );
        })}
        {!rows.length && <li className="st-cat-none">{unknown ? DASH : t("stats.cat.types.none")}</li>}
      </ul>
    </section>
  );
}

function issueText(i: Issue): string {
  switch (i.kind) {
    case "offline": return i.asOf ? t("stats.cat.health.offline", { name: i.name, date: dateText(i.asOf) }) : t("stats.cat.health.offlineNever", { name: i.name });
    case "error": return t("stats.cat.health.error", { name: i.name, why: i.message });
    case "attention": return t("stats.cat.health.attention", { name: i.name });
    case "failed": return t("stats.cat.health.failed", { pipe: t(`stats.cat.pipe.${i.pipeline}`), n: i.n, count: nf(i.n) });
    case "skipped": return t("stats.cat.health.skipped", { pipe: t(`stats.cat.pipe.${i.pipeline}`), n: i.n, count: nf(i.n) });
    case "missing": return t("stats.cat.health.missing", { n: i.n, count: nf(i.n) });
  }
}

function Health({ issues, unknown, ref }: { issues: Issue[]; unknown: boolean; ref?: React.Ref<HTMLElement> }) {
  return (
    <section className="st-card st-cat-health" data-fixed="health" id="st-cat-health" ref={ref} tabIndex={-1} aria-labelledby="st-cat-health-h">
      <h3 id="st-cat-health-h">{t("stats.cat.health.title")}</h3>
      <ul>
        {unknown ? <li className="st-cat-none">{DASH}</li> : issues.length === 0 ? <li className="st-cat-none">{t("stats.cat.health.ok")}</li>
          : issues.map((i, n) => <li key={n}><span className="st-cat-warn" aria-hidden="true">!</span>{issueText(i)}</li>)}
      </ul>
    </section>
  );
}

/** the note line: an error with its retry, else the offline note, else what the page reads; one slot, one height */
function Note({ s, error, onRetry, firstIndex }: { s: CatalogStats; error: string | null; onRetry(): void; firstIndex: boolean }) {
  if (error) {
    return (
      <div className="st-cat-note err" role="alert">
        <span>{t("stats.cat.note.error", { why: error })}</span>
        <button type="button" className="st-btn" onClick={onRetry}>{t("stats.error.retry")}</button>
      </div>
    );
  }
  const text = s.totals.offline > 0 ? t("stats.cat.note.offline", { n: s.totals.offline, count: nf(s.totals.offline) })
    : firstIndex ? t("stats.cat.note.indexing") : t("stats.cat.note.default");
  return <div className="st-cat-note" role="status"><span>{text}</span></div>;
}

export function CatalogSection({ stats, loading, error, onRetry, onAdd, onLearn }: {
  stats: CatalogStats | null; loading: boolean; error: string | null; onRetry(): void; onAdd(): void; onLearn(): void;
}) {
  const s = stats ?? NO_STATS;
  const state = stats ? pageState(stats) : "firstIndex";
  const unknown = !stats || state === "firstIndex";
  // what the database already knows in the first index (counts, sources, sizes) is shown; only what needs the capture dates is a dash
  const bare = !stats;
  const issues = useMemo(() => (stats ? health(stats) : []), [stats]);
  const healthBox = useRef<HTMLElement>(null);
  void loading;
  if (stats && state === "empty") {
    return <div className="st-cat st-wrap"><FirstRun kind="no-roots" title={t("stats.cat.first.title")} body={t("stats.cat.first.body")} onAdd={onAdd} onLearn={onLearn} /></div>;
  }
  return (
    <div className="st-cat st-wrap" aria-busy={!stats}>
      <Note s={s} error={error} onRetry={onRetry} firstIndex={state === "firstIndex" && !!stats} />
      <Head s={s} unknown={bare} issues={issues.length} onHealth={() => { healthBox.current?.scrollIntoView({ block: "nearest" }); healthBox.current?.focus({ preventScroll: true }); }} />
      <TimeCard s={s} unknown={unknown} />
      <Pipelines s={s} />
      <Sources list={s.sources} />
      <Types s={s} unknown={bare} />
      <Health issues={issues} unknown={bare} ref={healthBox} />
    </div>
  );
}
