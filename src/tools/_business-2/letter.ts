// Cover letter model: writes the letter text from templates, then lays it out in one of three designs.
import { fmt } from "../kit";
import { R, tint, type Block, type Doc } from "./layout";

export type Kind = "standard" | "career" | "graduate" | "referral" | "short";
export type Design = "formal" | "modern" | "minimal";
export type Letter = {
  v: 1;
  design: Design;
  accent: string;
  font: "sans" | "serif";
  paper: "a4" | "letter";
  kind: Kind;
  name: string;
  title: string;
  email: string;
  phone: string;
  address: string;
  link: string;
  date: string;
  recipient: string;
  recipientTitle: string;
  company: string;
  companyAddress: string;
  role: string;
  source: string;
  field: string;
  years: string;
  skills: string;
  achievement: string;
  why: string;
  availability: string;
  referrer: string;
  prevField: string;
  degree: string;
  signoff: string;
  body: string | null;
};

export function blankLetter(t: Record<string, string>): Letter {
  const d = new Date();
  return {
    v: 1,
    design: "formal",
    accent: "#1d4ed8",
    font: "serif",
    paper: typeof navigator !== "undefined" && /^en-(US|CA)|^es-(MX|US)/.test(navigator.language) ? "letter" : "a4",
    kind: "standard",
    name: t.exName,
    title: t.exTitle,
    email: "jordan.lee@example.com",
    phone: "+1 555 0187",
    address: t.exAddress,
    link: "linkedin.com/in/jordanlee",
    date: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`,
    recipient: t.exRecipient,
    recipientTitle: t.exRecipientTitle,
    company: t.exCompany,
    companyAddress: t.exCompanyAddress,
    role: t.exRole,
    source: t.exSource,
    field: t.exField,
    years: "6",
    skills: t.exSkills,
    achievement: t.exAchievement,
    why: t.exWhy,
    availability: t.exAvailability,
    referrer: "",
    prevField: "",
    degree: "",
    signoff: t.so_sincerely,
    body: null,
  };
}

export function isLetter(v: unknown): v is Letter {
  const l = v as Letter;
  return !!l && typeof l === "object" && l.v === 1 && typeof l.name === "string" && typeof l.kind === "string" && "role" in l;
}

const clean = (s: string) => s.trim().replace(/[.\s]+$/, "");

/** Writes the body paragraphs from the details and the chosen template. Empty details drop their sentence. */
export function writeBody(l: Letter, t: Record<string, string>): string {
  const v = {
    role: clean(l.role) || t.thisRole,
    company: clean(l.company) || t.yourCompany,
    src: l.source.trim() ? fmt(t.w_src, { source: clean(l.source) }) : "",
    field: clean(l.field),
    years: clean(l.years),
    skills: clean(l.skills),
    achievement: clean(l.achievement),
    why: clean(l.why),
    availability: clean(l.availability),
    referrer: clean(l.referrer),
    prevField: clean(l.prevField),
    degree: clean(l.degree),
  };
  const s = (key: string, need: (keyof typeof v)[] = []) => (need.every((k) => v[k]) ? fmt(t[key], v) : "");
  const para = (...xs: string[]) => xs.filter(Boolean).join(" ");
  const exp = v.years && v.field ? s("w_exp") : v.field ? s("w_expNoYears") : "";
  const ach = s("w_ach", ["achievement"]);
  const why = s("w_why", ["why"]);
  const close = para(s("w_close"), s("w_avail", ["availability"]));
  let ps: string[];
  switch (l.kind) {
    case "career":
      ps = [para(s("w_open"), v.prevField ? s(v.years ? "w_careerYears" : "w_career", ["prevField"]) : ""), para(s("w_transfer", ["skills"]), ach), why, close];
      break;
    case "graduate":
      ps = [v.degree ? s("w_gradOpen") : s("w_open"), para(s("w_gradSkills", ["skills"]), ach), why, close];
      break;
    case "referral":
      ps = [v.referrer ? s("w_refOpen") : s("w_open"), para(exp, s("w_skills", ["skills"]), ach), why, close];
      break;
    case "short":
      ps = [para(s("w_open"), exp, s("w_skills", ["skills"])), para(ach, why), s("w_shortClose")];
      break;
    default:
      ps = [s("w_open"), para(exp, s("w_skills", ["skills"]), ach), why, close];
  }
  return ps.filter(Boolean).join("\n\n");
}

export function niceDate(iso: string) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return iso;
  try {
    return new Intl.DateTimeFormat(undefined, { dateStyle: "long" }).format(new Date(+m[1], +m[2] - 1, +m[3]));
  } catch {
    return iso;
  }
}

export type Parts = { sender: string[]; contact: string[]; date: string; to: string[]; subject: string; salutation: string; paragraphs: string[]; signoff: string; name: string };

export function parts(l: Letter, t: Record<string, string>): Parts {
  const body = l.body ?? writeBody(l, t);
  return {
    sender: [l.name, l.title].map((x) => x.trim()).filter(Boolean),
    contact: [l.address, l.phone, l.email, l.link].map((x) => x.trim()).filter(Boolean),
    date: niceDate(l.date),
    to: [l.recipient, l.recipientTitle, l.company, ...l.companyAddress.split(/\r?\n/)].map((x) => x.trim()).filter(Boolean),
    subject: l.role.trim() ? fmt(t.subject, { role: l.role.trim() }) : "",
    salutation: l.recipient.trim() ? fmt(t.dear, { name: l.recipient.trim() }) : t.dearHiring,
    paragraphs: body.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean),
    signoff: (l.signoff.trim() || t.so_sincerely) + ",",
    name: l.name.trim(),
  };
}

export function letterDoc(l: Letter, t: Record<string, string>): Doc {
  const p = parts(l, t);
  const A = l.accent || "#111827";
  const ink = "#111827",
    soft = "#4b5563";
  const base = l.font === "serif" ? 11.5 : 10.5;
  const main: Block[] = [];
  const doc: Doc = { paper: l.paper, font: l.font, margin: 64, main };

  if (l.design === "modern") {
    main.push({ k: "text", runs: R(p.name, { bold: true }), size: 24, color: A });
    if (l.title.trim()) main.push({ k: "text", runs: R(l.title.trim()), size: 12, color: soft, mt: 1 });
    if (p.contact.length) main.push({ k: "text", runs: R(p.contact.join("   •   ")), size: base - 1.5, color: soft, mt: 6 });
    main.push({ k: "rule", color: tint(A, 0.5), w: 1.5, mt: 12, mb: 22 });
  } else if (l.design === "minimal") {
    main.push({ k: "text", runs: R(p.name.toUpperCase(), { bold: true }), size: 15, color: ink, align: "center" });
    if (p.contact.length) main.push({ k: "text", runs: R(p.contact.join("  |  ")), size: base - 2, color: soft, align: "center", mt: 5 });
    main.push({ k: "space", h: 30 });
  } else {
    for (const [i, s] of p.sender.entries()) main.push({ k: "text", runs: R(s, { bold: i === 0 }), size: i === 0 ? base + 2 : base, color: ink });
    for (const s of p.contact) main.push({ k: "text", runs: R(s), size: base - 0.5, color: soft });
    main.push({ k: "space", h: 22 });
  }
  if (p.date) main.push({ k: "text", runs: R(p.date), size: base, color: ink, mb: 16 });
  for (const s of p.to) main.push({ k: "text", runs: R(s), size: base, color: ink });
  if (p.to.length) main.push({ k: "space", h: 16 });
  if (p.subject) main.push({ k: "text", runs: R(p.subject, { bold: true }), size: base, color: l.design === "modern" ? A : ink, mb: 14 });
  main.push({ k: "text", runs: R(p.salutation), size: base, color: ink, mb: 10 });
  for (const para of p.paragraphs) main.push({ k: "text", runs: R(para), size: base, color: ink, lh: 1.45, mb: 10 });
  main.push({ k: "text", runs: R(p.signoff), size: base, color: ink, mt: 6, keep: 60 });
  main.push({ k: "space", h: 30 });
  main.push({ k: "text", runs: R(p.name, { bold: true }), size: base, color: ink });
  return doc;
}

export function letterText(l: Letter, t: Record<string, string>) {
  const p = parts(l, t);
  return [...p.sender, ...p.contact, "", p.date, "", ...p.to, "", ...(p.subject ? [p.subject, ""] : []), p.salutation, "", ...p.paragraphs.flatMap((x) => [x, ""]), p.signoff, "", p.name].join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

/** Word document via the docx package (loaded on demand). */
export async function letterDocx(l: Letter, t: Record<string, string>): Promise<Blob> {
  const { Document, Packer, Paragraph, TextRun, AlignmentType } = await import("docx");
  const p = parts(l, t);
  const font = l.font === "serif" ? "Times New Roman" : "Arial";
  const size = (l.font === "serif" ? 11.5 : 10.5) * 2;
  const para = (text: string, o: { bold?: boolean; after?: number; color?: string; sz?: number; center?: boolean } = {}) =>
    new Paragraph({
      alignment: o.center ? AlignmentType.CENTER : undefined,
      spacing: { after: o.after ?? 0, line: 300 },
      children: [new TextRun({ text, bold: o.bold, font, size: o.sz ?? size, color: (o.color ?? "#111827").replace("#", "") })],
    });
  const kids = [
    ...p.sender.map((s, i) => para(s, { bold: i === 0, sz: i === 0 ? size + 6 : size, color: i === 0 && l.design === "modern" ? l.accent : undefined, center: l.design === "minimal" })),
    ...p.contact.map((s) => para(s, { color: "#4b5563", sz: size - 2, center: l.design === "minimal" })),
    para("", { after: 240 }),
    para(p.date, { after: 240 }),
    ...p.to.map((s) => para(s)),
    para("", { after: 200 }),
    ...(p.subject ? [para(p.subject, { bold: true, after: 240 })] : []),
    para(p.salutation, { after: 200 }),
    ...p.paragraphs.map((x) => para(x, { after: 200 })),
    para(p.signoff, { after: 600 }),
    para(p.name, { bold: true }),
  ];
  const doc = new Document({
    creator: "Nifkit",
    title: p.subject || t.coverLetter,
    sections: [{ properties: { page: { size: l.paper === "letter" ? { width: 12240, height: 15840 } : { width: 11906, height: 16838 }, margin: { top: 1300, bottom: 1300, left: 1300, right: 1300 } } }, children: kids }],
  });
  return Packer.toBlob(doc);
}
