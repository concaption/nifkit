// Resume data model and the five layout templates, all built on the shared layout engine.
import { R, tint, type Block, type Doc, type Run } from "./layout";

export type Job = { role: string; company: string; location: string; start: string; end: string; bullets: string };
export type School = { degree: string; school: string; location: string; start: string; end: string; details: string };
export type Project = { name: string; link: string; desc: string };
export type Skill = { group: string; items: string };
export type Item = { title: string; sub: string; date: string; desc: string };
export type SectionId = "summary" | "experience" | "education" | "skills" | "projects" | "certifications" | "languages" | "custom";
export type Template = "classic" | "modern" | "banner" | "sidebar" | "minimal";

export type Resume = {
  v: 1;
  template: Template;
  accent: string;
  font: "sans" | "serif";
  paper: "a4" | "letter";
  name: string;
  title: string;
  email: string;
  phone: string;
  location: string;
  website: string;
  linkedin: string;
  summary: string;
  experience: Job[];
  education: School[];
  skills: Skill[];
  projects: Project[];
  certifications: Item[];
  languages: string;
  custom: Item[];
  headings: Partial<Record<SectionId, string>>;
  order: SectionId[];
  hidden: SectionId[];
};

export const SECTIONS: SectionId[] = ["summary", "experience", "projects", "education", "skills", "certifications", "languages", "custom"];
const SIDE: SectionId[] = ["skills", "languages", "certifications"];

export const blankJob = (): Job => ({ role: "", company: "", location: "", start: "", end: "", bullets: "" });
export const blankSchool = (): School => ({ degree: "", school: "", location: "", start: "", end: "", details: "" });
export const blankProject = (): Project => ({ name: "", link: "", desc: "" });
export const blankSkill = (): Skill => ({ group: "", items: "" });
export const blankItem = (): Item => ({ title: "", sub: "", date: "", desc: "" });

export function example(t: Record<string, string>): Resume {
  return {
    v: 1,
    template: "modern",
    accent: "#1d4ed8",
    font: "sans",
    paper: typeof navigator !== "undefined" && /^en-(US|CA)|^es-(MX|US)/.test(navigator.language) ? "letter" : "a4",
    name: t.exName,
    title: t.exTitle,
    email: "alex.morgan@example.com",
    phone: "+1 555 0142",
    location: t.exLocation,
    website: "alexmorgan.dev",
    linkedin: "linkedin.com/in/alexmorgan",
    summary: t.exSummary,
    experience: [
      { role: t.exRole1, company: t.exCompany1, location: t.exLocation, start: "2021", end: t.present, bullets: t.exBullets1 },
      { role: t.exRole2, company: t.exCompany2, location: t.exLocation2, start: "2018", end: "2021", bullets: t.exBullets2 },
    ],
    education: [{ degree: t.exDegree, school: t.exSchool, location: t.exLocation2, start: "2014", end: "2018", details: t.exEduDetails }],
    skills: [
      { group: t.exSkillGroup1, items: "TypeScript, React, Node.js, PostgreSQL, GraphQL" },
      { group: t.exSkillGroup2, items: "AWS, Docker, Terraform, GitHub Actions" },
      { group: t.exSkillGroup3, items: t.exSkillItems3 },
    ],
    projects: [{ name: t.exProject, link: "github.com/alexmorgan/ledger", desc: t.exProjectDesc }],
    certifications: [{ title: t.exCert, sub: "Amazon Web Services", date: "2023", desc: "" }],
    languages: t.exLanguages,
    custom: [],
    headings: {},
    order: SECTIONS.slice(),
    hidden: ["custom"],
  };
}

export function isResume(v: unknown): v is Resume {
  const r = v as Resume;
  return !!r && typeof r === "object" && r.v === 1 && typeof r.name === "string" && Array.isArray(r.experience) && Array.isArray(r.order);
}

/** Fills any fields a saved file is missing (older versions, hand-edited JSON). */
export function normalize(v: Resume, base: Resume): Resume {
  const order = [...v.order.filter((s) => SECTIONS.includes(s)), ...SECTIONS.filter((s) => !v.order.includes(s))];
  return { ...base, ...v, order, hidden: Array.isArray(v.hidden) ? v.hidden : [], headings: v.headings ?? {} };
}

const lines = (s: string) =>
  s
    .split(/\r?\n/)
    .map((l) => l.replace(/^\s*[-*•]\s*/, "").trim())
    .filter(Boolean);
const range = (a: string, b: string) => (a && b ? `${a} - ${b}` : a || b);
const join = (xs: string[], sep: string) => xs.filter(Boolean).join(sep);

type Sty = {
  base: number;
  ink: string;
  soft: string;
  accent: string;
  heading: (title: string) => Block[];
  companyInline: boolean;
  gap: number;
};

function entry(sty: Sty, title: string, org: string, place: string, dates: string, bullets: string[], extra?: string): Block[] {
  const out: Block[] = [];
  const left: Run[] = sty.companyInline && org ? [{ text: title, bold: true }, { text: title ? `  ${org}` : org, color: sty.accent }] : R(title || org, { bold: true });
  out.push({ k: "row", left, right: R(dates), size: sty.base + 0.5, color: sty.ink, rightColor: sty.soft, mt: sty.gap });
  const sub = sty.companyInline ? place : join([title ? org : "", place], ", ");
  if (sub) out.push({ k: "text", runs: R(sub, { italic: !sty.companyInline }), size: sty.base - 0.5, color: sty.soft, mb: 2 });
  if (extra) out.push({ k: "text", runs: R(extra), size: sty.base, color: sty.ink, lh: 1.35, mt: 1 });
  if (bullets.length) out.push({ k: "bullets", items: bullets.map((b) => R(b)), size: sty.base, color: sty.ink, mt: 2 });
  return out;
}

function section(id: SectionId, r: Resume, t: Record<string, string>, sty: Sty, compact = false): Block[] {
  const head = (r.headings[id] || "").trim() || t["sec_" + id];
  const b: Block[] = [];
  switch (id) {
    case "summary":
      if (!r.summary.trim()) return [];
      b.push({ k: "text", runs: R(r.summary.trim()), size: sty.base, color: sty.ink, lh: 1.4 });
      break;
    case "experience":
      for (const j of r.experience) if (j.role || j.company) b.push(...entry(sty, j.role, j.company, j.location, range(j.start, j.end), lines(j.bullets)));
      break;
    case "education":
      for (const e of r.education) if (e.degree || e.school) b.push(...entry(sty, e.degree, e.school, e.location, range(e.start, e.end), [], e.details.trim()));
      break;
    case "projects":
      for (const p of r.projects) if (p.name) b.push(...entry(sty, p.name, "", p.link, "", lines(p.desc)));
      break;
    case "certifications":
    case "custom":
      for (const it of id === "custom" ? r.custom : r.certifications)
        if (it.title)
          b.push(
            ...(compact
              ? ([
                  { k: "text", runs: R(it.title, { bold: true }), size: sty.base, color: sty.ink, mt: 3 },
                  ...(it.sub || it.date ? [{ k: "text", runs: R(join([it.sub, it.date], ", ")), size: sty.base - 1, color: sty.soft } as Block] : []),
                ] as Block[])
              : entry(sty, it.title, it.sub, "", it.date, lines(it.desc))),
          );
      break;
    case "skills":
      for (const s of r.skills)
        if (s.items.trim())
          b.push(
            compact
              ? { k: "text", runs: [...R(s.group, { bold: true }), ...(s.group ? [{ text: "\n" }] : []), { text: s.items.trim() }], size: sty.base - 0.5, color: sty.ink, lh: 1.35, mt: 4 }
              : { k: "text", runs: [...(s.group ? [{ text: `${s.group}: `, bold: true }] : []), { text: s.items.trim() }], size: sty.base, color: sty.ink, lh: 1.35, mt: 2 },
          );
      break;
    case "languages":
      if (!r.languages.trim()) return [];
      b.push(compact ? { k: "bullets", items: r.languages.split(/[,\n]/).map((x) => R(x.trim())).filter((x) => x.length), size: sty.base - 0.5, color: sty.ink } : { k: "text", runs: R(r.languages.trim()), size: sty.base, color: sty.ink });
      break;
  }
  if (!b.length) return [];
  return [...sty.heading(head), ...b];
}

function contact(r: Resume) {
  return [r.email, r.phone, r.location, r.website, r.linkedin].map((s) => s.trim()).filter(Boolean);
}

export function resumeDoc(r: Resume, t: Record<string, string>): Doc {
  const A = r.accent || "#111827";
  const ink = "#111827",
    soft = "#4b5563";
  const visible = r.order.filter((s) => !r.hidden.includes(s));
  const base = r.font === "serif" ? 10.5 : 9.75;
  const doc: Doc = { paper: r.paper, font: r.font, margin: 46, main: [], pageNumbers: false };

  switch (r.template) {
    case "classic": {
      const sty: Sty = {
        base,
        ink,
        soft,
        accent: ink,
        companyInline: false,
        gap: 6,
        heading: (h) => [
          { k: "text", runs: R(h.toUpperCase(), { bold: true }), size: base + 1, color: ink, mt: 14, keep: 40 },
          { k: "rule", color: ink, w: 0.8, mt: 1, mb: 3 },
        ],
      };
      doc.main.push({ k: "text", runs: R(r.name, { bold: true }), size: 24, align: "center", color: ink });
      if (r.title) doc.main.push({ k: "text", runs: R(r.title), size: 12, align: "center", color: soft, mt: 2 });
      const ct = contact(r);
      if (ct.length) doc.main.push({ k: "text", runs: R(ct.join("  |  ")), size: base - 0.5, align: "center", color: soft, mt: 6 });
      for (const s of visible) doc.main.push(...section(s, r, t, sty));
      break;
    }
    case "modern":
    case "minimal": {
      const minimal = r.template === "minimal";
      const sty: Sty = {
        base,
        ink,
        soft,
        accent: minimal ? soft : A,
        companyInline: true,
        gap: 7,
        heading: minimal
          ? (h) => [{ k: "text", runs: R(h.toUpperCase(), { bold: true }), size: base - 1, color: "#6b7280", mt: 16, mb: 2, keep: 40 }]
          : (h) => [
              { k: "text", runs: R(h, { bold: true }), size: base + 2.5, color: A, mt: 15, keep: 40 },
              { k: "rule", color: tint(A, 0.7), w: 1, mt: 2, mb: 2 },
            ],
      };
      doc.main.push({ k: "text", runs: R(r.name, { bold: !minimal }), size: minimal ? 26 : 25, color: minimal ? ink : A });
      if (r.title) doc.main.push({ k: "text", runs: R(r.title), size: 12.5, color: soft, mt: 1 });
      const ct = contact(r);
      if (ct.length) doc.main.push({ k: "text", runs: R(ct.join("   •   ")), size: base - 0.75, color: soft, mt: 7 });
      for (const s of visible) doc.main.push(...section(s, r, t, sty));
      break;
    }
    case "banner": {
      const sty: Sty = {
        base,
        ink,
        soft,
        accent: A,
        companyInline: true,
        gap: 7,
        heading: (h) => [{ k: "text", runs: R(h.toUpperCase(), { bold: true }), size: base + 0.5, color: A, mt: 15, mb: 3, keep: 40 }],
      };
      const ct = contact(r);
      doc.top = {
        bg: A,
        pad: 34,
        blocks: [
          { k: "text", runs: R(r.name, { bold: true }), size: 26, color: "#ffffff" },
          ...(r.title ? [{ k: "text", runs: R(r.title), size: 12.5, color: tint(A, 0.75), mt: 2 } as Block] : []),
          ...(ct.length ? [{ k: "text", runs: R(ct.join("   •   ")), size: base - 0.75, color: "#ffffff", mt: 9 } as Block] : []),
        ],
      };
      for (const s of visible) doc.main.push(...section(s, r, t, sty));
      break;
    }
    case "sidebar": {
      const sty: Sty = {
        base,
        ink,
        soft,
        accent: A,
        companyInline: true,
        gap: 7,
        heading: (h) => [
          { k: "text", runs: R(h.toUpperCase(), { bold: true }), size: base + 0.5, color: A, mt: 14, keep: 40 },
          { k: "rule", color: tint(A, 0.6), w: 0.8, mt: 2, mb: 2 },
        ],
      };
      const sideSty: Sty = { ...sty, base: base - 0.25, heading: (h) => [{ k: "text", runs: R(h.toUpperCase(), { bold: true }), size: base - 0.5, color: A, mt: 16, mb: 3, keep: 40 }] };
      const ct = contact(r);
      const side: Block[] = [];
      if (ct.length) {
        side.push({ k: "text", runs: R(t.sec_contact.toUpperCase(), { bold: true }), size: base - 0.5, color: A, mt: 4, mb: 3 });
        for (const x of ct) side.push({ k: "text", runs: R(x), size: base - 1, color: ink, mb: 2.5 });
      }
      for (const s of visible.filter((s) => SIDE.includes(s))) side.push(...section(s, r, t, sideSty, true));
      doc.side = { width: 178, at: "start", bg: tint(A, 0.9), blocks: side, pad: 22 };
      doc.margin = 40;
      doc.main.push({ k: "text", runs: R(r.name, { bold: true }), size: 24, color: ink });
      if (r.title) doc.main.push({ k: "text", runs: R(r.title), size: 12.5, color: A, mt: 2 });
      for (const s of visible.filter((s) => !SIDE.includes(s))) doc.main.push(...section(s, r, t, sty));
      break;
    }
  }
  return doc;
}

/** Plain-text version (for copying into job portals). */
export function resumeText(r: Resume, t: Record<string, string>) {
  const out: string[] = [r.name, r.title, contact(r).join(" | "), ""];
  for (const s of r.order.filter((x) => !r.hidden.includes(x))) {
    const head = ((r.headings[s] || "").trim() || t["sec_" + s]).toUpperCase();
    const body: string[] = [];
    if (s === "summary" && r.summary.trim()) body.push(r.summary.trim());
    if (s === "experience") for (const j of r.experience) if (j.role || j.company) body.push(join([j.role, j.company], ", ") + (range(j.start, j.end) ? ` (${range(j.start, j.end)})` : ""), ...lines(j.bullets).map((b) => `- ${b}`), "");
    if (s === "education") for (const e of r.education) if (e.degree || e.school) body.push(join([e.degree, e.school], ", ") + (range(e.start, e.end) ? ` (${range(e.start, e.end)})` : ""), ...(e.details.trim() ? [e.details.trim()] : []), "");
    if (s === "projects") for (const p of r.projects) if (p.name) body.push(join([p.name, p.link], " - "), ...lines(p.desc).map((b) => `- ${b}`), "");
    if (s === "skills") for (const k of r.skills) if (k.items.trim()) body.push(k.group ? `${k.group}: ${k.items.trim()}` : k.items.trim());
    if (s === "languages" && r.languages.trim()) body.push(r.languages.trim());
    if (s === "certifications" || s === "custom") for (const it of s === "custom" ? r.custom : r.certifications) if (it.title) body.push(join([it.title, it.sub, it.date], ", "), ...lines(it.desc).map((b) => `- ${b}`));
    if (body.length) out.push(head, ...body, "");
  }
  return out
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
