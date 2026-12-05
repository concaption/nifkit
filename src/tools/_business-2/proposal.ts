// Project proposal model and layouts.
import { fmt } from "../kit";
import { R, tint, type Block, type Doc } from "./layout";
import { encodable } from "./render";
import { niceDate } from "./letter";

export type Deliverable = { title: string; desc: string };
export type Phase = { name: string; when: string; desc: string };
export type Line = { desc: string; qty: string; price: string };
export type PDesign = "classic" | "modern" | "minimal";
export type Proposal = {
  v: 1;
  design: PDesign;
  accent: string;
  font: "sans" | "serif";
  paper: "a4" | "letter";
  cover: boolean;
  title: string;
  number: string;
  date: string;
  valid: string;
  fromName: string;
  fromCompany: string;
  fromContact: string;
  toName: string;
  toCompany: string;
  toContact: string;
  overview: string;
  scope: string;
  outScope: string;
  deliverables: Deliverable[];
  phases: Phase[];
  items: Line[];
  currency: string;
  taxRate: string;
  discount: string;
  payment: string;
  terms: string;
  why: string;
  signatures: boolean;
};

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export function exampleProposal(t: Record<string, string>): Proposal {
  const d = new Date();
  const v = new Date(d.getTime() + 30 * 86400000);
  let currency = "USD";
  try {
    const region = new Intl.Locale(navigator.language).maximize().region;
    const map: Record<string, string> = { GB: "GBP", IN: "INR", PK: "PKR", JP: "JPY", CN: "CNY", CA: "CAD", AU: "AUD", AE: "AED", SA: "SAR", CH: "CHF", BR: "BRL", MX: "MXN" };
    const euro = ["DE", "FR", "ES", "IT", "NL", "BE", "AT", "IE", "PT", "FI", "GR"];
    currency = euro.includes(region ?? "") ? "EUR" : map[region ?? ""] ?? "USD";
  } catch {
    /* default */
  }
  return {
    v: 1,
    design: "modern",
    accent: "#0f766e",
    font: "sans",
    paper: typeof navigator !== "undefined" && /^en-(US|CA)|^es-(MX|US)/.test(navigator.language) ? "letter" : "a4",
    cover: true,
    title: t.exTitle,
    number: "P-2026-014",
    date: iso(d),
    valid: iso(v),
    fromName: t.exFromName,
    fromCompany: t.exFromCompany,
    fromContact: "hello@northwind.studio\n+1 555 0110",
    toName: t.exToName,
    toCompany: t.exToCompany,
    toContact: "",
    overview: t.exOverview,
    scope: t.exScope,
    outScope: t.exOutScope,
    deliverables: [
      { title: t.exDel1, desc: t.exDel1d },
      { title: t.exDel2, desc: t.exDel2d },
      { title: t.exDel3, desc: t.exDel3d },
    ],
    phases: [
      { name: t.exPh1, when: t.exPh1w, desc: t.exPh1d },
      { name: t.exPh2, when: t.exPh2w, desc: t.exPh2d },
      { name: t.exPh3, when: t.exPh3w, desc: t.exPh3d },
    ],
    items: [
      { desc: t.exItem1, qty: "1", price: "2400" },
      { desc: t.exItem2, qty: "1", price: "6800" },
      { desc: t.exItem3, qty: "10", price: "95" },
    ],
    currency,
    taxRate: "",
    discount: "",
    payment: t.exPayment,
    terms: t.exTerms,
    why: t.exWhy,
    signatures: true,
  };
}

export function isProposal(v: unknown): v is Proposal {
  const p = v as Proposal;
  return !!p && typeof p === "object" && p.v === 1 && typeof p.title === "string" && Array.isArray(p.items) && Array.isArray(p.phases);
}

const num = (s: string) => {
  const v = parseFloat(String(s).replace(/,/g, ""));
  return Number.isFinite(v) ? v : 0;
};

export function totals(p: Proposal) {
  const sub = p.items.reduce((s, it) => s + num(it.qty || "1") * num(it.price), 0);
  const disc = (sub * num(p.discount)) / 100;
  const tax = ((sub - disc) * num(p.taxRate)) / 100;
  return { sub, disc, tax, total: sub - disc + tax };
}

/** Currency text the PDF fonts can draw: the symbol when possible, otherwise the ISO code. */
export function money(x: number, currency: string) {
  const f = (display: "narrowSymbol" | "code") => {
    try {
      return new Intl.NumberFormat(undefined, { style: "currency", currency, currencyDisplay: display }).format(Math.round(x * 100) / 100);
    } catch {
      return `${currency} ${x.toFixed(2)}`;
    }
  };
  const a = f("narrowSymbol");
  return [...a].every((ch) => encodable(ch) || ch === " " || ch === " ") ? a : f("code");
}

const bullets = (s: string) =>
  s
    .split(/\r?\n/)
    .map((l) => l.replace(/^\s*[-*•]\s*/, "").trim())
    .filter(Boolean);

export function proposalDoc(p: Proposal, t: Record<string, string>): Doc {
  const A = p.accent || "#111827";
  const ink = "#111827",
    soft = "#4b5563";
  const base = p.font === "serif" ? 11 : 10;
  const main: Block[] = [];
  const doc: Doc = { paper: p.paper, font: p.font, margin: 54, main, pageNumbers: true };
  const accent = p.design === "minimal" ? ink : A;

  const head = (h: string): Block[] =>
    p.design === "classic"
      ? [
          { k: "text", runs: R(h, { bold: true }), size: base + 3, color: ink, mt: 18, keep: 50 },
          { k: "rule", color: "#d1d5db", w: 0.75, mt: 3, mb: 6 },
        ]
      : p.design === "minimal"
        ? [{ k: "text", runs: R(h.toUpperCase(), { bold: true }), size: base - 0.5, color: "#6b7280", mt: 20, mb: 6, keep: 50 }]
        : [{ k: "text", runs: R(h, { bold: true }), size: base + 4, color: A, mt: 20, mb: 6, keep: 50 }];
  const para = (s: string): Block[] => s.split(/\n\s*\n/).map((x) => ({ k: "text", runs: R(x.trim()), size: base, color: ink, lh: 1.45, mb: 6 }) as Block);
  const from = [p.fromName, p.fromCompany].filter((x) => x.trim()).join(", ");
  const to = [p.toName, p.toCompany].filter((x) => x.trim()).join(", ");

  if (p.cover) {
    if (p.design !== "minimal") main.push({ k: "rule", color: accent, w: 6, mt: 120, mb: 26 });
    else main.push({ k: "space", h: 150 });
    main.push({ k: "text", runs: R(t.proposalWord.toUpperCase(), { bold: true }), size: base, color: accent, mb: 8 });
    main.push({ k: "text", runs: R(p.title || t.untitled, { bold: true }), size: 30, color: ink, lh: 1.15 });
    main.push({ k: "space", h: 40 });
    if (to) main.push({ k: "text", runs: [{ text: `${t.preparedFor}  `, color: soft }, { text: to, bold: true }], size: base + 2, color: ink, mb: 6 });
    if (from) main.push({ k: "text", runs: [{ text: `${t.preparedBy}  `, color: soft }, { text: from, bold: true }], size: base + 2, color: ink, mb: 6 });
    const meta = [p.number && fmt(t.numberLabel, { n: p.number }), p.date && niceDate(p.date), p.valid && fmt(t.validUntil, { date: niceDate(p.valid) })].filter(Boolean) as string[];
    if (meta.length) main.push({ k: "text", runs: R(meta.join("   •   ")), size: base, color: soft, mt: 14 });
    main.push({ k: "break" });
  } else {
    main.push({ k: "text", runs: R(p.title || t.untitled, { bold: true }), size: 22, color: p.design === "modern" ? A : ink });
    const meta = [p.number && fmt(t.numberLabel, { n: p.number }), p.date && niceDate(p.date), p.valid && fmt(t.validUntil, { date: niceDate(p.valid) })].filter(Boolean) as string[];
    if (meta.length) main.push({ k: "text", runs: R(meta.join("   •   ")), size: base - 0.5, color: soft, mt: 4 });
    main.push({ k: "space", h: 6 });
  }
  // Parties.
  const fromLines = [p.fromName, p.fromCompany, ...p.fromContact.split(/\r?\n/)].map((x) => x.trim()).filter(Boolean);
  const toLines = [p.toName, p.toCompany, ...p.toContact.split(/\r?\n/)].map((x) => x.trim()).filter(Boolean);
  if (fromLines.length || toLines.length) {
    main.push({
      k: "table",
      cols: [{ w: 1 }, { w: 1 }],
      head: [t.preparedFor, t.preparedBy],
      rows: [[toLines.join("\n"), fromLines.join("\n")]],
      size: base,
      color: ink,
      headColor: soft,
      mt: 8,
    });
  }

  if (p.overview.trim()) main.push(...head(t.sec_overview), ...para(p.overview));
  if (p.scope.trim()) main.push(...head(t.sec_scope), { k: "bullets", items: bullets(p.scope).map((b) => R(b)), size: base, color: ink });
  if (p.outScope.trim()) main.push(...head(t.sec_outScope), { k: "bullets", items: bullets(p.outScope).map((b) => R(b)), size: base, color: soft });
  const dels = p.deliverables.filter((d) => d.title.trim());
  if (dels.length) {
    main.push(...head(t.sec_deliverables));
    dels.forEach((d, i) => {
      main.push({ k: "text", runs: [{ text: `${i + 1}.  `, color: accent, bold: true }, { text: d.title.trim(), bold: true }], size: base + 0.5, color: ink, mt: i ? 7 : 0, keep: 30 });
      if (d.desc.trim()) main.push({ k: "text", runs: R(d.desc.trim()), size: base, color: soft, lh: 1.4 });
    });
  }
  const phases = p.phases.filter((x) => x.name.trim());
  if (phases.length) {
    main.push(...head(t.sec_timeline), {
      k: "table",
      cols: [{ w: 2.2 }, { w: 1.6 }, { w: 4.5 }],
      head: [t.colPhase, t.colWhen, t.colDetails],
      rows: phases.map((x) => [x.name.trim(), x.when.trim(), x.desc.trim()]),
      size: base - 0.5,
      headBg: p.design === "minimal" ? "#f3f4f6" : tint(A, 0.88),
      headColor: ink,
      line: "#e5e7eb",
      color: ink,
    });
  }
  const items = p.items.filter((x) => x.desc.trim() || num(x.price));
  if (items.length) {
    const tt = totals(p);
    const m = (x: number) => money(x, p.currency);
    const rows = items.map((x) => [x.desc.trim(), (x.qty || "1").trim(), m(num(x.price)), m(num(x.qty || "1") * num(x.price))]);
    const strong: number[] = [];
    if (tt.disc || tt.tax) {
      rows.push(["", "", t.subtotal, m(tt.sub)]);
      if (tt.disc) rows.push(["", "", fmt(t.discountRow, { n: num(p.discount) }), "-" + m(tt.disc)]);
      if (tt.tax) rows.push(["", "", fmt(t.taxRow, { n: num(p.taxRate) }), m(tt.tax)]);
    }
    rows.push(["", "", t.total, m(tt.total)]);
    strong.push(rows.length - 1);
    main.push(...head(t.sec_pricing), {
      k: "table",
      cols: [{ w: 4.6 }, { w: 0.9, align: "end" }, { w: 1.8, align: "end" }, { w: 1.8, align: "end" }],
      head: [t.colItem, t.colQty, t.colPrice, t.colAmount],
      rows,
      strong,
      size: base - 0.5,
      headBg: p.design === "minimal" ? "#f3f4f6" : tint(A, 0.88),
      headColor: ink,
      line: "#e5e7eb",
      color: ink,
    });
  }
  if (p.payment.trim()) main.push(...head(t.sec_payment), ...para(p.payment));
  if (p.why.trim()) main.push(...head(t.sec_why), ...para(p.why));
  if (p.terms.trim()) main.push(...head(t.sec_terms), ...para(p.terms));
  if (p.signatures) {
    main.push(...head(t.sec_acceptance), { k: "text", runs: R(t.acceptText), size: base, color: ink, lh: 1.4 });
    main.push({ k: "sig", labels: [fmt(t.sigFor, { who: p.toCompany.trim() || p.toName.trim() || t.client }), fmt(t.sigFor, { who: p.fromCompany.trim() || p.fromName.trim() || t.provider })], size: base - 1, mt: 6 });
    main.push({ k: "sig", labels: [t.dateLabel, t.dateLabel], size: base - 1 });
  }
  return doc;
}
