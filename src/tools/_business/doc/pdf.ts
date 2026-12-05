// Draws a document as a real PDF with pdf-lib (loaded on demand). Standard fonts only, so text
// outside Latin-1/Windows-1252 is replaced with "?" and reported (the print fallback handles any script).
import type { PDFFont, PDFPage, RGB } from "pdf-lib";
import { fmtDate, fmtQty, filled, lineAmount, lineQty, money, num, totals, type Col, type DocConfig, type DocState } from "./model";

const EXTRA = "€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ";
function encodable(ch: string) {
  const c = ch.codePointAt(0)!;
  return (c >= 32 && c <= 126) || (c >= 160 && c <= 255) || EXTRA.includes(ch);
}

export async function renderPdf(cfg: DocConfig, s: DocState, t: Record<string, string>): Promise<{ bytes: Uint8Array; lossy: boolean }> {
  const { PDFDocument, StandardFonts, rgb } = await import("pdf-lib");
  const doc = await PDFDocument.create();
  doc.setTitle(`${s.title} ${s.meta.number ?? ""}`.trim());
  doc.setCreator("Nifkit");
  doc.setProducer("Nifkit");
  const reg = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  let lossy = false;
  const safe = (x: string) =>
    [...x.replace(/\t/g, "    ").replace(/\u00a0|\u202f/g, " ")]
      .map((ch) => {
        if (encodable(ch)) return ch;
        lossy = true;
        return "?";
      })
      .join("");
  const hex = (h: string): RGB => {
    const m = /^#?([0-9a-f]{6})$/i.exec(h);
    const n = m ? parseInt(m[1], 16) : 0x111827;
    return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
  };
  const ink = hex("#111827"),
    soft = hex("#4b5563"),
    faint = hex("#9ca3af"),
    line = hex("#e5e7eb"),
    accent = hex(s.accent || "#111827");
  // Money: use the symbol when the font has it, else the ISO code.
  const m = (x: number) => {
    const a = money(x, s.currency);
    return [...a].every((ch) => encodable(ch) || ch === "\u00a0" || ch === "\u202f") ? safe(a) : safe(money(x, s.currency, false));
  };

  const [W, H] = s.paper === "letter" ? [612, 792] : [595.28, 841.89];
  const M = 42;
  let page: PDFPage = doc.addPage([W, H]);
  let y = H - M;

  const width = (txt: string, f: PDFFont, size: number) => f.widthOfTextAtSize(txt, size);
  const text = (txt: string, x: number, yy: number, o: { f?: PDFFont; size?: number; color?: RGB; align?: "start" | "end" } = {}) => {
    const f = o.f ?? reg,
      size = o.size ?? 9.5;
    const v = safe(txt);
    const xx = o.align === "end" ? x - width(v, f, size) : x;
    page.drawText(v, { x: xx, y: yy, size, font: f, color: o.color ?? ink });
  };
  const wrap = (txt: string, f: PDFFont, size: number, max: number): string[] => {
    const out: string[] = [];
    for (const para of txt.split(/\r?\n/).map(safe)) {
      if (!para) {
        out.push("");
        continue;
      }
      let cur = "";
      for (const word of para.split(/(\s+)/)) {
        if (!word) continue;
        if (width(cur + word, f, size) <= max) {
          cur += word;
          continue;
        }
        if (cur.trim()) out.push(cur.trimEnd());
        cur = /^\s+$/.test(word) ? "" : word;
        // A single word longer than the line: hard-break it.
        while (width(cur, f, size) > max && cur.length > 1) {
          let k = cur.length - 1;
          while (k > 1 && width(cur.slice(0, k), f, size) > max) k--;
          out.push(cur.slice(0, k));
          cur = cur.slice(k);
        }
      }
      out.push(cur.trimEnd());
    }
    return out;
  };
  const newPage = () => {
    page = doc.addPage([W, H]);
    y = H - M;
  };
  const ensure = (h: number) => {
    if (y - h < M + 14) newPage();
  };

  // Header: logo at start, title + meta at end.
  let logoBottom = y;
  if (s.logo.startsWith("data:image/png")) {
    try {
      const img = await doc.embedPng(s.logo);
      const sc = Math.min(170 / img.width, 56 / img.height, 1);
      const w = img.width * sc,
        h = img.height * sc;
      page.drawImage(img, { x: M, y: y - h, width: w, height: h });
      logoBottom = y - h;
    } catch {
      /* skip a broken logo */
    }
  }
  text(s.title.toUpperCase(), W - M, y - 20, { f: bold, size: 20, color: accent, align: "end" });
  let my = y - 40;
  const meta = cfg.meta.filter((f) => (s.meta[f.key] ?? "").trim()).map((f) => [t["m_" + f.key], f.type === "date" ? fmtDate(s.meta[f.key]) : s.meta[f.key], f.key] as const);
  const valW = Math.max(0, ...meta.map(([, v, k]) => width(safe(v), k === "number" ? bold : reg, 9)));
  for (const [label, v, k] of meta) {
    text(v, W - M, my, { size: 9, f: k === "number" ? bold : reg, align: "end" });
    text(label, W - M - valW - 14, my, { size: 9, color: soft, align: "end" });
    my -= 14;
  }
  y = Math.min(logoBottom, my + 14) - 30;

  // Parties.
  const parties = cfg.parties.map((p) => [p, p === "from" ? s.from : p === "to" ? s.to : s.ship] as const).filter(([, v]) => v.trim());
  if (parties.length) {
    const gap = 20,
      colW = (W - 2 * M - gap * (parties.length - 1)) / parties.length;
    let low = y;
    parties.forEach(([p, v], i) => {
      const x = M + i * (colW + gap);
      let yy = y;
      text((t[p + "Label"] ?? "").toUpperCase(), x, yy, { f: bold, size: 7.5, color: faint });
      yy -= 14;
      v.split(/\r?\n/).forEach((raw, li) => {
        for (const l of wrap(raw, li === 0 ? bold : reg, 9.5, colW)) {
          text(l, x, yy, { f: li === 0 ? bold : reg, color: li === 0 ? ink : soft });
          yy -= 13;
        }
      });
      low = Math.min(low, yy);
    });
    y = low - 18;
  }

  // Items table.
  const cols = cfg.cols.filter((c) => cfg.prices || (c !== "rate" && c !== "amount"));
  const fixed: Partial<Record<Col, number>> = { sku: 70, date: 66, category: 84, qty: 48, shipped: 52, rate: 78, amount: 84 };
  const avail = W - 2 * M;
  const descW = Math.max(120, avail - cols.reduce((a, c) => a + (c === "desc" ? 0 : fixed[c] ?? 60), 0));
  const cw = (c: Col) => (c === "desc" ? descW : fixed[c] ?? 60);
  const isNum = (c: Col) => c === "qty" || c === "rate" || c === "amount" || c === "shipped";
  const pad = 5;
  const header = () => {
    ensure(24);
    let x = M;
    for (const c of cols) {
      const label = (t["col_" + c] ?? c).toUpperCase();
      text(label, isNum(c) ? x + cw(c) - pad : x + pad, y - 10, { f: bold, size: 7.5, color: soft, align: isNum(c) ? "end" : "start" });
      x += cw(c);
    }
    y -= 16;
    page.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 1.5, color: accent });
    y -= 4;
  };
  header();
  const items = s.items.filter(filled);
  const cellText = (c: Col, it: (typeof items)[number]) =>
    c === "qty" ? fmtQty(lineQty(cfg, it)) : c === "shipped" ? it.shipped : c === "rate" ? (it.rate.trim() ? m(num(it.rate)) : "") : c === "amount" ? m(lineAmount(cfg, it)) : c === "date" ? fmtDate(it.date) : it[c];
  for (const it of items) {
    const lines = cols.map((c) => (isNum(c) ? [safe(cellText(c, it))] : wrap(cellText(c, it), reg, 9.5, cw(c) - 2 * pad)));
    const rowH = Math.max(...lines.map((l) => l.length)) * 12.5 + 10;
    if (y - rowH < M + 14) {
      newPage();
      header();
    }
    let x = M;
    cols.forEach((c, i) => {
      lines[i].forEach((l, li) => text(l, isNum(c) ? x + cw(c) - pad : x + pad, y - 13 - li * 12.5, { align: isNum(c) ? "end" : "start" }));
      x += cw(c);
    });
    y -= rowH;
    page.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 0.6, color: line });
  }
  if (!items.length) {
    text(t.noItems, M + pad, y - 14, { color: faint });
    y -= 24;
  }

  // Totals.
  const tot = totals(cfg, s);
  const rows: [string, string, boolean][] = [];
  if (cfg.prices) {
    const extras = (cfg.discount && tot.discount > 0) || (cfg.tax && tot.tax > 0) || tot.shipping > 0;
    if (extras) rows.push([t.subtotal, m(tot.subtotal), false]);
    if (cfg.discount && tot.discount > 0) rows.push([s.discountType === "pct" ? `${t.discount} (${s.discount}%)` : t.discount, "-" + m(tot.discount), false]);
    if (cfg.tax && tot.tax > 0) rows.push([`${s.taxLabel || t.tax} (${s.taxRate}%)${s.taxInclusive ? " " + t.included : ""}`, m(tot.tax), false]);
    if (tot.shipping > 0) rows.push([t.shipping, m(tot.shipping), false]);
    rows.push([t.totalLabel, m(tot.total), true]);
    if (cfg.paid !== "none" && (tot.paid !== 0 || cfg.paid === "full")) {
      rows.push([t.paidLabel, m(tot.paid), false]);
      rows.push([t.balanceLabel, m(tot.balance), true]);
    }
  } else {
    rows.push([t.col_qty, fmtQty(tot.qty), false]);
    if (cfg.cols.includes("shipped")) rows.push([t.col_shipped, fmtQty(tot.shipped), true]);
  }
  ensure(rows.length * 17 + 20);
  y -= 8;
  const tx = W - M - 230;
  for (const [label, v, strong] of rows) {
    if (strong) {
      page.drawLine({ start: { x: tx, y: y + 2 }, end: { x: W - M, y: y + 2 }, thickness: 0.6, color: line });
      y -= 4;
    }
    text(label, tx, y - 11, { f: strong ? bold : reg, size: strong ? 10.5 : 9.5, color: strong ? ink : soft });
    text(v, W - M, y - 11, { f: strong ? bold : reg, size: strong ? 10.5 : 9.5, align: "end" });
    y -= 17;
  }

  // Notes and terms.
  for (const [label, body] of [
    [t.notes, s.notes],
    [t.terms, s.terms],
  ]) {
    if (!body.trim()) continue;
    y -= 14;
    ensure(30);
    text(label.toUpperCase(), M, y - 8, { f: bold, size: 7.5, color: faint });
    y -= 20;
    for (const l of wrap(body, reg, 9.5, W - 2 * M)) {
      ensure(13);
      text(l, M, y - 2, { color: soft });
      y -= 13;
    }
  }

  // Signature lines.
  if (cfg.signatures.length) {
    y -= 46;
    ensure(30);
    const gap = 36,
      sw = (W - 2 * M - gap * (cfg.signatures.length - 1)) / cfg.signatures.length;
    cfg.signatures.forEach((k, i) => {
      const x = M + i * (sw + gap);
      page.drawLine({ start: { x, y }, end: { x: x + sw, y }, thickness: 0.8, color: soft });
      text(t["sig_" + k] ?? k, x, y - 12, { size: 8.5, color: soft });
    });
  }

  const pages = doc.getPages();
  if (pages.length > 1)
    pages.forEach((p, i) => {
      const label = `${i + 1} / ${pages.length}`;
      p.drawText(label, { x: W - M - reg.widthOfTextAtSize(label, 8), y: M - 18, size: 8, font: reg, color: faint });
    });
  return { bytes: await doc.save(), lossy };
}

/** Print the preview node in a hidden iframe (the browser's "Save as PDF" handles every script). */
export function printNode(node: HTMLElement, paper: "a4" | "letter", title: string) {
  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  frame.style.cssText = "position:fixed;width:0;height:0;border:0;inset-inline-end:0;bottom:0;";
  document.body.appendChild(frame);
  const d = frame.contentDocument!;
  d.open();
  d.write(
    `<!doctype html><html><head><meta charset="utf-8"><title>${title.replace(/[<>&]/g, "")}</title><style>@page{size:${paper === "letter" ? "letter" : "A4"};margin:0}html,body{margin:0;padding:0;background:#fff}*{-webkit-print-color-adjust:exact;print-color-adjust:exact}</style></head><body>${node.outerHTML}</body></html>`,
  );
  d.close();
  const go = () => {
    const w = frame.contentWindow;
    if (!w) return frame.remove();
    w.addEventListener("afterprint", () => setTimeout(() => frame.remove(), 100));
    setTimeout(() => frame.remove(), 120_000);
    w.focus();
    w.print();
  };
  const imgs = Array.from(d.images);
  if (imgs.every((i) => i.complete)) setTimeout(go, 50);
  else Promise.all(imgs.map((i) => (i.complete ? null : new Promise((r) => (i.onload = i.onerror = r))))).then(go);
}
