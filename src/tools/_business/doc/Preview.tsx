"use client";
// Live HTML preview of a document. Inline styles only, so its outerHTML prints on its own.
import { forwardRef, type CSSProperties } from "react";
import { fmtDate, fmtQty, filled, lineAmount, lineQty, money, num, totals, type Col, type DocConfig, type DocState } from "./model";

export const PAGE = { a4: { w: 794, h: 1123 }, letter: { w: 816, h: 1056 } };

const ink = "#111827",
  soft = "#4b5563",
  faint = "#9ca3af",
  line = "#e5e7eb";

export function colLabel(t: Record<string, string>, col: Col) {
  return t["col_" + col] ?? col;
}

const numeric = (c: Col) => c === "qty" || c === "rate" || c === "amount" || c === "shipped";

export function partyLines(s: string) {
  return s.split(/\r?\n/).map((l) => l.trimEnd());
}

export const Preview = forwardRef<HTMLDivElement, { cfg: DocConfig; s: DocState; t: Record<string, string>; dir?: "ltr" | "rtl" }>(function Preview({ cfg, s, t, dir = "ltr" }, ref) {
  // Letter spacing breaks Arabic joining, so it is only used left-to-right.
  const ls = (v: number) => (dir === "rtl" ? 0 : v);
  const tot = totals(cfg, s);
  const page = PAGE[s.paper];
  const m = (x: number) => money(x, s.currency);
  const accent = s.accent || "#111827";
  const cols = cfg.cols.filter((c) => cfg.prices || (c !== "rate" && c !== "amount"));
  const cell = (c: Col, extra: CSSProperties = {}): CSSProperties => ({
    padding: "8px 6px",
    textAlign: numeric(c) ? "end" : "start",
    whiteSpace: c === "desc" ? "pre-wrap" : "nowrap",
    width: c === "desc" ? "auto" : undefined,
    verticalAlign: "top",
    ...extra,
  });
  const value = (c: Col, it: DocState["items"][number]) => {
    switch (c) {
      case "qty":
        return fmtQty(lineQty(cfg, it));
      case "shipped":
        return it.shipped.trim() ? it.shipped : "";
      case "rate":
        return it.rate.trim() ? m(num(it.rate)) : "";
      case "amount":
        return m(lineAmount(cfg, it));
      case "date":
        return fmtDate(it.date);
      default:
        return it[c];
    }
  };
  const metaRows = cfg.meta.filter((f) => (s.meta[f.key] ?? "").trim());
  const row = (label: string, v: string, strong = false) => (
    <tr key={label}>
      <td style={{ padding: "4px 0", color: strong ? ink : soft, fontWeight: strong ? 700 : 400 }}>{label}</td>
      <td style={{ padding: "4px 0", textAlign: "end", fontWeight: strong ? 700 : 400, color: ink, whiteSpace: "nowrap" }}>
        <span dir="ltr">{v}</span>
      </td>
    </tr>
  );
  const items = s.items.filter(filled);

  return (
    <div
      ref={ref}
      dir={dir}
      style={{ width: page.w, minHeight: page.h, boxSizing: "border-box", padding: 56, background: "#ffffff", color: ink, fontFamily: "Helvetica, Arial, 'Segoe UI', 'Noto Sans', 'Noto Sans Arabic', Tahoma, sans-serif", fontSize: 13, lineHeight: 1.45 }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 24 }}>
        <div style={{ minWidth: 0 }}>{s.logo ? <img src={s.logo} alt="" style={{ maxHeight: 72, maxWidth: 220, objectFit: "contain", display: "block" }} /> : null}</div>
        <div style={{ textAlign: "end" }}>
          <div style={{ fontSize: 28, fontWeight: 700, letterSpacing: ls(0.5), color: accent, textTransform: "uppercase" }}>{s.title}</div>
          <table style={{ marginTop: 8, marginInlineStart: "auto", borderCollapse: "collapse", fontSize: 12 }}>
            <tbody>
              {metaRows.map((f) => (
                <tr key={f.key}>
                  <td style={{ padding: "2px 0", paddingInlineEnd: 16, color: soft }}>{t["m_" + f.key]}</td>
                  <td style={{ padding: "2px 0", textAlign: "end", fontWeight: f.key === "number" ? 700 : 400 }}>
                    {f.type === "date" || f.key === "number" ? <span dir="ltr">{f.type === "date" ? fmtDate(s.meta[f.key]) : s.meta[f.key]}</span> : s.meta[f.key]}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div style={{ display: "flex", gap: 24, marginTop: 36, flexWrap: "wrap" }}>
        {cfg.parties.map((p) => {
          const text = p === "from" ? s.from : p === "to" ? s.to : s.ship;
          if (!text.trim()) return null;
          const lines = partyLines(text);
          return (
            <div key={p} style={{ flex: "1 1 0", minWidth: 180 }}>
              <div style={{ fontSize: 11, fontWeight: 700, textTransform: "uppercase", letterSpacing: ls(0.6), color: faint, marginBottom: 4 }}>{t[p + "Label"]}</div>
              <div style={{ fontWeight: 700 }}>{lines[0]}</div>
              {lines.slice(1).map((l, i) => (
                <div key={i} style={{ color: soft }}>
                  {l || " "}
                </div>
              ))}
            </div>
          );
        })}
      </div>

      <table style={{ width: "100%", borderCollapse: "collapse", marginTop: 32 }}>
        <thead>
          <tr style={{ borderBottom: `2px solid ${accent}` }}>
            {cols.map((c) => (
              <th key={c} style={cell(c, { fontSize: 11, textTransform: "uppercase", letterSpacing: ls(0.5), color: soft, fontWeight: 700 })}>
                {colLabel(t, c)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {items.map((it) => (
            <tr key={it.id} style={{ borderBottom: `1px solid ${line}` }}>
              {cols.map((c) => (
                <td key={c} style={cell(c)}>
                  {numeric(c) || c === "date" ? <span dir="ltr">{value(c, it)}</span> : value(c, it)}
                </td>
              ))}
            </tr>
          ))}
          {!items.length && (
            <tr style={{ borderBottom: `1px solid ${line}` }}>
              <td colSpan={cols.length} style={{ padding: "16px 6px", color: faint }}>
                {t.noItems}
              </td>
            </tr>
          )}
        </tbody>
      </table>

      <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 16 }}>
        <table style={{ width: 300, borderCollapse: "collapse" }}>
          <tbody>
            {cfg.prices ? (
              <>
                {(cfg.discount && tot.discount > 0) || (cfg.tax && tot.tax > 0) || tot.shipping > 0 ? row(t.subtotal, m(tot.subtotal)) : null}
                {cfg.discount && tot.discount > 0 ? row(s.discountType === "pct" ? `${t.discount} (${s.discount}%)` : t.discount, "-" + m(tot.discount)) : null}
                {cfg.tax && tot.tax > 0 ? row(`${s.taxLabel || t.tax} (${s.taxRate}%)${s.taxInclusive ? " " + t.included : ""}`, m(tot.tax)) : null}
                {tot.shipping > 0 ? row(t.shipping, m(tot.shipping)) : null}
                <tr>
                  <td colSpan={2} style={{ borderTop: `1px solid ${line}`, paddingTop: 4 }} />
                </tr>
                {row(t.totalLabel, m(tot.total), true)}
                {cfg.paid !== "none" && (tot.paid !== 0 || cfg.paid === "full") ? row(t.paidLabel, m(tot.paid)) : null}
                {cfg.paid !== "none" && (tot.paid !== 0 || cfg.paid === "full") ? row(t.balanceLabel, m(tot.balance), true) : null}
              </>
            ) : (
              <>
                {row(t.col_qty, fmtQty(tot.qty))}
                {cfg.cols.includes("shipped") ? row(t.col_shipped, fmtQty(tot.shipped), true) : null}
              </>
            )}
          </tbody>
        </table>
      </div>

      {[
        [t.notes, s.notes],
        [t.terms, s.terms],
      ].map(([label, text]) =>
        text.trim() ? (
          <div key={label} style={{ marginTop: 28 }}>
            <div style={{ fontSize: 11, fontWeight: 700, textTransform: "uppercase", letterSpacing: ls(0.6), color: faint, marginBottom: 4 }}>{label}</div>
            <div style={{ whiteSpace: "pre-wrap", color: soft }}>{text}</div>
          </div>
        ) : null,
      )}

      {cfg.signatures.length > 0 && (
        <div style={{ display: "flex", gap: 40, marginTop: 56 }}>
          {cfg.signatures.map((k) => (
            <div key={k} style={{ flex: "1 1 0" }}>
              <div style={{ borderTop: `1px solid ${soft}`, paddingTop: 6, fontSize: 12, color: soft }}>{t["sig_" + k]}</div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
});
