// Open Library helpers for book-lookup: ISBN maths, API URLs, result shaping and citations.
// Research: memory/discovery/tool-research/book-lookup.md. Open Library data is CC0.

export const OL = "https://openlibrary.org";
export const COVERS = "https://covers.openlibrary.org";

/** Digits (and a trailing X) of an ISBN-like string. */
export const isbnDigits = (s: string) => s.toUpperCase().replace(/[^0-9X]/g, "");

export function isValidIsbn10(d: string): boolean {
  if (!/^\d{9}[\dX]$/.test(d)) return false;
  let sum = 0;
  for (let i = 0; i < 10; i++) sum += (d[i] === "X" ? 10 : Number(d[i])) * (10 - i);
  return sum % 11 === 0;
}
export function isValidIsbn13(d: string): boolean {
  if (!/^\d{13}$/.test(d)) return false;
  let sum = 0;
  for (let i = 0; i < 13; i++) sum += Number(d[i]) * (i % 2 ? 3 : 1);
  return sum % 10 === 0;
}
/** A valid ISBN-13 or ISBN-10 found in the text (whole input, hyphens and spaces allowed), else null. */
export function asIsbn(s: string): string | null {
  const t = s.trim();
  if (!/^(isbn(-1[03])?:?\s*)?[\d\sXx-]{10,17}$/i.test(t)) return null;
  const d = isbnDigits(t.replace(/^isbn(-1[03])?:?/i, ""));
  return isValidIsbn13(d) || isValidIsbn10(d) ? d : null;
}
export function isbn10to13(d: string): string {
  const core = `978${d.slice(0, 9)}`;
  let sum = 0;
  for (let i = 0; i < 12; i++) sum += Number(core[i]) * (i % 2 ? 3 : 1);
  return core + ((10 - (sum % 10)) % 10);
}
export function isbn13to10(d: string): string | null {
  if (!d.startsWith("978")) return null;
  const core = d.slice(3, 12);
  let sum = 0;
  for (let i = 0; i < 9; i++) sum += Number(core[i]) * (10 - i);
  const c = (11 - (sum % 11)) % 11;
  return core + (c === 10 ? "X" : String(c));
}
/** Hyphen-free pair for display and copy. */
export function bothIsbns(d: string): { isbn13: string; isbn10: string | null } {
  const isbn13 = d.length === 10 ? isbn10to13(d) : d;
  return { isbn13, isbn10: d.length === 10 ? d : isbn13to10(d) };
}

const FIELDS = "key,title,subtitle,author_name,first_publish_year,cover_i,isbn,edition_count,ratings_average,ratings_count,number_of_pages_median,publisher,language";
export const searchUrl = (q: string, page = 1, by: "all" | "title" | "author" = "all") => `${OL}/search.json?${new URLSearchParams({ [by === "all" ? "q" : by]: q, page: String(page), limit: "20", fields: FIELDS })}`;
export const isbnUrl = (isbn: string) => `${OL}/api/books?bibkeys=ISBN:${isbn}&format=json&jscmd=data`;
export const workUrl = (key: string) => `${OL}${key}.json`;
export const ratingsUrl = (key: string) => `${OL}${key}/ratings.json`;
export const coverId = (id: number, size: "S" | "M" | "L") => `${COVERS}/b/id/${id}-${size}.jpg`;
export const coverIsbn = (isbn: string, size: "S" | "M" | "L") => `${COVERS}/b/isbn/${isbn}-${size}.jpg?default=false`;

export type Doc = {
  key: string;
  title: string;
  subtitle?: string;
  author_name?: string[];
  first_publish_year?: number;
  cover_i?: number;
  isbn?: string[];
  edition_count?: number;
  ratings_average?: number;
  ratings_count?: number;
  number_of_pages_median?: number;
  publisher?: string[];
  language?: string[];
};
export type Edition = {
  key: string;
  title: string;
  subtitle?: string;
  authors?: { name: string; url?: string }[];
  publishers?: { name: string }[];
  publish_date?: string;
  publish_places?: { name: string }[];
  number_of_pages?: number;
  identifiers?: Record<string, string[]>;
  subjects?: { name: string; url?: string }[];
  cover?: { small?: string; medium?: string; large?: string };
  url?: string;
  works?: { key: string }[];
};

/** The best ISBN of a search doc: first valid 13-digit, else first valid 10-digit. */
export function docIsbn(d: Doc): string | null {
  const list = d.isbn ?? [];
  return list.find((x) => isValidIsbn13(x)) ?? list.find((x) => isValidIsbn10(x)) ?? null;
}

export type Book = { title: string; subtitle?: string; authors: string[]; publisher?: string; year?: string; place?: string; isbn?: string; pages?: number; url?: string };

const yearOf = (s?: string) => s?.match(/\d{4}/)?.[0];
/** "Roald Dahl" -> ["Dahl", "Roald"] (family name last word, rest given). */
function split(name: string): [string, string] {
  const p = name.trim().split(/\s+/);
  if (p.length < 2) return [name.trim(), ""];
  return [p[p.length - 1], p.slice(0, -1).join(" ")];
}
const initials = (given: string) => given.split(/[\s-]+/).filter(Boolean).map((g) => `${g[0].toUpperCase()}.`).join(" ");

export type Style = "apa" | "mla" | "chicago" | "harvard" | "bibtex" | "ris";

/** A book citation in plain text (italics are not representable; titles are left plain). */
export function cite(b: Book, style: Style): string {
  const out = citeRaw(b, style);
  return style === "bibtex" || style === "ris" ? out : out.replace(/\.\.(?=\s|$)/g, ".");
}

function citeRaw(b: Book, style: Style): string {
  const A = b.authors;
  const title = b.subtitle ? `${b.title}: ${b.subtitle}` : b.title;
  const y = b.year ?? "n.d.";
  const pub = b.publisher ?? "";
  if (style === "apa") {
    const names = A.map((a) => { const [f, g] = split(a); return g ? `${f}, ${initials(g)}` : f; });
    const au = names.length > 1 ? `${names.slice(0, -1).join(", ")}, & ${names[names.length - 1]}` : names[0] ?? "";
    return `${au ? `${au} ` : ""}(${y}). ${title}.${pub ? ` ${pub}.` : ""}`.trim();
  }
  if (style === "mla") {
    const [f, g] = split(A[0] ?? "");
    const au = A.length === 0 ? "" : A.length === 1 ? `${f}${g ? `, ${g}` : ""}. ` : A.length === 2 ? `${f}${g ? `, ${g}` : ""}, and ${A[1]}. ` : `${f}${g ? `, ${g}` : ""}, et al. `;
    return `${au}${title}. ${pub ? `${pub}, ` : ""}${y}.`;
  }
  if (style === "chicago") {
    const [f, g] = split(A[0] ?? "");
    const rest = A.slice(1);
    const au = A.length === 0 ? "" : `${f}${g ? `, ${g}` : ""}${rest.length ? `${rest.length > 1 ? ", " + rest.slice(0, -1).join(", ") + "," : ""} and ${rest[rest.length - 1]}` : ""}. `;
    return `${au}${title}. ${b.place ? `${b.place}: ` : ""}${pub ? `${pub}, ` : ""}${y}.`;
  }
  if (style === "harvard") {
    const names = A.map((a) => { const [f, g] = split(a); return g ? `${f}, ${initials(g)}` : f; });
    const au = names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}` : names[0] ?? "";
    return `${au} (${y}) ${title}. ${b.place ? `${b.place}: ` : ""}${pub}.`.replace(/ \./, ".").trim();
  }
  const key = `${split(A[0] ?? "book")[0].toLowerCase().replace(/[^a-z0-9]/g, "")}${b.year ?? ""}`;
  if (style === "bibtex") {
    const f = [["title", title], ["author", A.join(" and ")], ["publisher", pub], ["address", b.place ?? ""], ["year", b.year ?? ""], ["isbn", b.isbn ?? ""], ["pages", b.pages ? String(b.pages) : ""], ["url", b.url ?? ""]].filter(([, v]) => v);
    return `@book{${key || "book"},\n${f.map(([k, v]) => `  ${k} = {${v}}`).join(",\n")}\n}`;
  }
  const lines = ["TY  - BOOK", ...A.map((a) => { const [f, g] = split(a); return `AU  - ${f}${g ? `, ${g}` : ""}`; }), `TI  - ${title}`, pub && `PB  - ${pub}`, b.place && `CY  - ${b.place}`, b.year && `PY  - ${b.year}`, b.isbn && `SN  - ${b.isbn}`, b.url && `UR  - ${b.url}`, "ER  - "].filter(Boolean);
  return lines.join("\n");
}

export function bookFrom(ed: Edition | null, doc: Doc | null, isbn?: string): Book {
  return {
    title: ed?.title ?? doc?.title ?? "",
    subtitle: ed?.subtitle ?? doc?.subtitle,
    authors: ed?.authors?.map((a) => a.name) ?? doc?.author_name ?? [],
    publisher: ed?.publishers?.[0]?.name ?? doc?.publisher?.[0],
    year: yearOf(ed?.publish_date) ?? (doc?.first_publish_year ? String(doc.first_publish_year) : undefined),
    place: ed?.publish_places?.[0]?.name,
    isbn: isbn ?? (doc ? docIsbn(doc) ?? undefined : undefined),
    pages: ed?.number_of_pages ?? doc?.number_of_pages_median,
    url: ed?.url?.replace(/^http:/, "https:") ?? (doc ? `${OL}${doc.key}` : undefined),
  };
}
