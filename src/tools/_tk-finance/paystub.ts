// Pay stub model and PDF. The PDF reuses the business pack's text engines (src/tools/_business/doc): Helvetica for
// Latin-1 text, embedded Noto fonts (downloaded once, cached) for anything else. pdf-lib loads on demand.
import type { PDFPage, RGB } from "pdf-lib";
import { browserSource, fontPlan } from "../_business/doc/fonts";
import type { TextEngine } from "../_business/doc/text";

export type StubLine = { id: number; desc: string; hours: string; rate: string; amount: string; ytd: string };

export type StubState = {
  company: string;
  companyAddr: string;
  employee: string;
  employeeAddr: string;
  employeeId: string;
  periodStart: string;
  periodEnd: string;
  payDate: string;
  checkNo: string;
  currency: string;
  periodsSoFar: string;
  ytdMode: "auto" | "manual";
  earnings: StubLine[];
  deductions: StubLine[];
  accent: string;
};

const n = (s: string) => {
  const x = Number(String(s).replace(/[,\s]/g, ""));
  return Number.isFinite(x) ? x : 0;
};

export function lineAmount(l: StubLine): number {
  if (l.hours.trim() && l.rate.trim()) return n(l.hours) * n(l.rate);
  return n(l.amount);
}

export function lineYtd(l: StubLine, s: StubState): number {
  if (s.ytdMode === "manual") return n(l.ytd) + lineAmount(l);
  return lineAmount(l) * Math.max(1, Math.floor(n(s.periodsSoFar) || 1));
}

export function stubTotals(s: StubState) {
  const used = (ls: StubLine[]) => ls.filter((l) => l.desc.trim() || lineAmount(l));
  const gross = used(s.earnings).reduce((a, l) => a + lineAmount(l), 0);
  const ded = used(s.deductions).reduce((a, l) => a + lineAmount(l), 0);
  const grossYtd = used(s.earnings).reduce((a, l) => a + lineYtd(l, s), 0);
  const dedYtd = used(s.deductions).reduce((a, l) => a + lineYtd(l, s), 0);
  return { gross, ded, net: gross - ded, grossYtd, dedYtd, netYtd: grossYtd - dedYtd, earnings: used(s.earnings), deductions: used(s.deductions) };
}

export function money(x: number, currency: string, symbol = true): string {
  try {
    return new Intl.NumberFormat("en-US", symbol ? { style: "currency", currency } : { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(x);
  } catch {
    return x.toFixed(2);
  }
}

export function fmtDate(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return iso;
  return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])).toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric", timeZone: "UTC" });
}

/** Plain-text version (for copying, and for choosing fonts). */
export function stubText(s: StubState, t: Record<string, string>): string {
  const T = stubTotals(s);
  const m = (x: number) => money(x, s.currency);
  const rows = (ls: StubLine[]) => ls.map((l) => `${l.desc}${l.hours.trim() ? ` (${l.hours} x ${l.rate})` : ""}: ${m(lineAmount(l))}  ${t.ytd}: ${m(lineYtd(l, s))}`);
  return [
    t.title.toUpperCase(),
    s.company,
    s.companyAddr,
    "",
    `${t.employee}: ${s.employee}${s.employeeId ? ` (${s.employeeId})` : ""}`,
    s.employeeAddr,
    `${t.period}: ${fmtDate(s.periodStart)} - ${fmtDate(s.periodEnd)}`,
    `${t.payDate}: ${fmtDate(s.payDate)}${s.checkNo ? `   ${t.checkNo}: ${s.checkNo}` : ""}`,
    "",
    t.earnings,
    ...rows(T.earnings),
    `${t.gross}: ${m(T.gross)}  ${t.ytd}: ${m(T.grossYtd)}`,
    "",
    t.deductions,
    ...rows(T.deductions),
    `${t.totalDed}: ${m(T.ded)}  ${t.ytd}: ${m(T.dedYtd)}`,
    "",
    `${t.net}: ${m(T.net)}  ${t.ytd}: ${m(T.netYtd)}`,
  ]
    .filter((x) => x !== undefined)
    .join("\n");
}

export async function stubPdf(s: StubState, t: Record<string, string>): Promise<{ bytes: Uint8Array; lossy: boolean }> {
  const { PDFDocument, rgb } = await import("pdf-lib");
  const { standardEngine, unicodeEngine } = await import("../_business/doc/text");
  const doc = await PDFDocument.create();
  doc.setTitle(`${t.title} ${s.employee} ${s.payDate}`.trim());
  doc.setCreator("Nifkit");
  doc.setProducer("Nifkit");
  const plan = fontPlan(stubText(s, t));
  const eng: TextEngine = plan ? await unicodeEngine(doc, plan, browserSource) : await standardEngine(doc);
  const hex = (h: string): RGB => {
    const m = /^#?([0-9a-f]{6})$/i.exec(h);
    const v = m ? parseInt(m[1], 16) : 0x111827;
    return rgb(((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255);
  };
  const ink = hex("#111827"),
    soft = hex("#4b5563"),
    line = hex("#e5e7eb"),
    accent = hex(s.accent);
  const W = 612,
    H = 792,
    M = 48;
  const page: PDFPage = doc.addPage([W, H]);
  const text = (x: string, xx: number, y: number, o: { bold?: boolean; size?: number; color?: RGB; right?: boolean } = {}) => {
    const v = eng.prepare(x);
    if (v) eng.draw(page, v, xx, y, { bold: o.bold, size: o.size ?? 9.5, color: o.color ?? ink, align: o.right ? "right" : "left", dir: "ltr" });
  };
  const hline = (y: number, c = line, th = 0.8) => page.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: th, color: c });
  const fit = (x: string, max: number, size: number, bold = false) => {
    let v = eng.prepare(x);
    while (v.length > 4 && eng.width(v, size, bold, "ltr") > max) v = v.slice(0, -4) + "...";
    return v;
  };
  const m = (x: number) => money(x, s.currency, [...money(x, s.currency)].every((ch) => ch.charCodeAt(0) < 256) || !!plan);

  let y = H - M;
  page.drawRectangle({ x: 0, y: H - 6, width: W, height: 6, color: accent });
  text(s.company || " ", M, y - 6, { bold: true, size: 15 });
  text(t.title.toUpperCase(), W - M, y - 6, { bold: true, size: 13, color: accent, right: true });
  y -= 24;
  for (const l of s.companyAddr.split("\n").filter(Boolean).slice(0, 4)) {
    text(l, M, y, { size: 9, color: soft });
    y -= 12;
  }
  y = Math.min(y, H - M - 60) - 10;
  hline(y);
  y -= 18;
  // Employee block (start) and pay details (end).
  const top = y;
  text(t.employee.toUpperCase(), M, y, { bold: true, size: 8, color: soft });
  y -= 14;
  text(s.employee, M, y, { bold: true, size: 11 });
  y -= 13;
  if (s.employeeId) {
    text(`${t.employeeId}: ${s.employeeId}`, M, y, { size: 9, color: soft });
    y -= 12;
  }
  for (const l of s.employeeAddr.split("\n").filter(Boolean).slice(0, 4)) {
    text(l, M, y, { size: 9, color: soft });
    y -= 12;
  }
  let y2 = top;
  const kv = (k: string, v: string) => {
    if (!v) return;
    text(k, W - M - 200, y2, { size: 9, color: soft });
    text(v, W - M, y2, { size: 9, bold: true, right: true });
    y2 -= 14;
  };
  kv(t.periodStart, fmtDate(s.periodStart));
  kv(t.periodEnd, fmtDate(s.periodEnd));
  kv(t.payDate, fmtDate(s.payDate));
  kv(t.checkNo, s.checkNo);
  y = Math.min(y, y2) - 14;

  const T = stubTotals(s);
  const cols = [M, M + 230, M + 300, M + 380, W - M - 80, W - M];
  const table = (title: string, ls: typeof T.earnings, hours: boolean, totalLabel: string, tot: number, totYtd: number) => {
    page.drawRectangle({ x: M, y: y - 6, width: W - 2 * M, height: 20, color: hex("#f3f4f6") });
    text(title.toUpperCase(), cols[0] + 6, y, { bold: true, size: 8.5 });
    if (hours) {
      text(t.hours, cols[2], y, { bold: true, size: 8.5, right: true });
      text(t.rate, cols[3], y, { bold: true, size: 8.5, right: true });
    }
    text(t.current, cols[4], y, { bold: true, size: 8.5, right: true });
    text(t.ytd, cols[5] - 6, y, { bold: true, size: 8.5, right: true });
    y -= 20;
    for (const l of ls) {
      text(fit(l.desc || "-", 220, 9.5), cols[0] + 6, y);
      if (hours && l.hours.trim()) {
        text(l.hours, cols[2], y, { right: true });
        text(m(n(l.rate)), cols[3], y, { right: true });
      }
      text(m(lineAmount(l)), cols[4], y, { right: true });
      text(m(lineYtd(l, s)), cols[5] - 6, y, { right: true });
      y -= 16;
    }
    hline(y + 10);
    text(totalLabel, cols[0] + 6, y - 2, { bold: true });
    text(m(tot), cols[4], y - 2, { bold: true, right: true });
    text(m(totYtd), cols[5] - 6, y - 2, { bold: true, right: true });
    y -= 30;
  };
  table(t.earnings, T.earnings, true, t.gross, T.gross, T.grossYtd);
  table(t.deductions, T.deductions, false, t.totalDed, T.ded, T.dedYtd);

  // Net pay box.
  page.drawRectangle({ x: M, y: y - 30, width: W - 2 * M, height: 44, borderColor: accent, borderWidth: 1.2, color: hex("#ffffff") });
  text(t.net.toUpperCase(), M + 12, y - 13, { bold: true, size: 11 });
  text(m(T.net), cols[5] - 10, y - 9, { bold: true, size: 14, color: accent, right: true });
  text(`${t.ytd} ${m(T.netYtd)}`, cols[5] - 10, y - 23, { size: 8, color: soft, right: true });
  y -= 60;
  text(t.footer, M, Math.max(M, y), { size: 7.5, color: soft });
  return { bytes: await doc.save(), lossy: eng.lossy };
}
