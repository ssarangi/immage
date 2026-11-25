// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 the Immage authors

// The photo hover card (notes/grid-hover-card-spec.md): out of flow (a fixed portal), never takes the pointer, and every row has
// the height photoCardModel.ts gives it, so late data fills a reserved row and the card never resizes.
import "./photoCard.css";
import { createPortal } from "react-dom";
import { language, t } from "./i18n";
import { LABEL_COLORS } from "./library";
import { CARD_W, GAP, PAD, cardHeight, cardRows, placeCard, type CardInput, type Rect, type Row } from "./photoCardModel";

export const PHOTO_CARD_ID = "photo-card";

function RowView({ r }: { r: Row }) {
  const lines = r.lines.map((l, k) => (
    <div key={k} className={`pc-line${l.tone ? ` ${l.tone}` : ""}${l.skeleton ? " skeleton" : ""}`}>{l.skeleton ? "" : l.text}</div>
  ));
  switch (r.id) {
    case "header":
      return <div className="pc-row pc-header" style={{ height: r.h }}>{lines}
        {r.tags?.map((x, k) => <span key={k} className="pc-tag">{x}</span>)}</div>;
    case "status":
      return <div className="pc-row pc-status" style={{ height: r.h }}>
        <span className="pc-stars" aria-hidden="true">{"★".repeat(r.stars ?? 0)}<span className="off">{"★".repeat(5 - (r.stars ?? 0))}</span></span>
        <span className="pc-dots">{LABEL_COLORS.map((c, k) => ((r.labels ?? 0) & (1 << k) ? <span key={k} className="dot" style={{ background: c }} /> : null))}</span>
        {lines}</div>;
    case "keywords":
      return <div className="pc-row pc-keywords" style={{ height: r.h }}>
        <span className="pc-chips">{r.chips?.map((c, k) => <span key={k} className={`pc-chip${c.auto ? " auto" : ""}`}>{c.auto ? "✦ " : ""}{c.text}</span>)}{lines}</span>
        {r.more && <span className="pc-more">{r.more}</span>}</div>;
    default:
      return <div className={`pc-row pc-${r.id}`} style={{ height: r.h }}>{lines}</div>;
  }
}

export function PhotoCard({ input, rect, mode }: { input: CardInput; rect: Rect; mode: "side" | "above" }) {
  const rows = cardRows(input, t, language);
  const h = cardHeight(rows);
  const at = placeCard(rect, { w: CARD_W, h }, { w: window.innerWidth, h: window.innerHeight }, mode);
  return createPortal(
    <div id={PHOTO_CARD_ID} className="photo-card" role="tooltip" style={{ left: at.left, top: at.top, width: CARD_W, height: h, padding: PAD, gap: GAP }}>
      {rows.map((r) => <RowView key={r.id} r={r} />)}
    </div>, document.body);
}
