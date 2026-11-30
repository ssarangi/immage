// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 the Immage authors

import type { ReactNode } from "react";
import { t } from "../i18n";
import { nf } from "../statsFormat";

export interface Tab { id: string; label: string; count?: number | null }

/** Sticky underline tabs (two fixed-height rows with the filter bar) and the primary Open in grid button. */
export function StatsNav({ tabs, active, onJump, openCount, onOpenGrid, busy, filterBar, refreshing, ref, catalog, scope }: {
  ref?: React.Ref<HTMLElement>; tabs: Tab[]; active: string; onJump(id: string): void; openCount: number | null; onOpenGrid(): void; busy: boolean; filterBar: ReactNode; refreshing: boolean;
  /** the Catalog tab: no filters apply and there is nothing to open in the grid */
  catalog?: boolean;
  /** where the numbers come from: the filtered library, or the whole Catalog (an accent dot and words, so colour is not the only cue) */
  scope?: { text: string; tone: "library" | "catalog" } | null;
}) {
  return (
    <nav className="st-nav" ref={ref} aria-label={t("stats.nav.label")}>
      <div className="st-wrap">
        <div className="st-nav-row">
          {tabs.map((tab) => (
            <button key={tab.id} type="button" className="st-tab" aria-current={active === tab.id ? "true" : undefined} onClick={() => onJump(tab.id)}>
              {tab.label}{tab.count != null && tab.count > 0 && <span className="st-tab-n">{nf(tab.count)}</span>}
            </button>
          ))}
          <span className="st-grow" />
          {scope && <span className={`st-scope-chip ${scope.tone}`} role="status">{scope.text}</span>}
          {!catalog && <button type="button" className="st-btn primary" onClick={onOpenGrid} disabled={!openCount || busy}>
            {t("stats.openGrid", { n: openCount ?? 0, count: nf(openCount ?? 0) })}
          </button>}
        </div>
        {filterBar}
      </div>
      <div className={`st-progress${refreshing ? " on" : ""}`} aria-hidden="true" />
    </nav>
  );
}
