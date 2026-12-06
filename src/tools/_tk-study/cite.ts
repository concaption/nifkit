// Citation formatting for APA 7, MLA 9, Chicago 17 (notes and bibliography), Harvard (Cite Them Right) and
// Vancouver (ICMJE/NLM). Books, web pages and journal articles. Output is a small list of runs so the same
// entry can be copied as rich text (italics kept) and as plain text.

export type Style = "apa" | "mla" | "chicago" | "harvard" | "vancouver";
export const STYLES: Style[] = ["apa", "mla", "chicago", "harvard", "vancouver"];
export type Kind = "book" | "website" | "journal";

export type Author = { family: string; given: string; org?: boolean };

export type Source = {
  kind: Kind;
  authors: string; // one per line: "Last, First Middle", "First Last" or "=Organization"
  title: string;
  container: string; // website name or journal name
  publisher: string;
  place: string;
  edition: string;
  year: string;
  date: string; // YYYY-MM-DD (web page publication date, optional)
  accessed: string; // YYYY-MM-DD
  volume: string;
  issue: string;
  pages: string;
  doi: string;
  url: string;
};

export type Run = { text: string; i?: boolean };
export type Out = { entry: Run[]; inText: string; narrative: string; note?: Run[] };

export function parseAuthors(raw: string): Author[] {
  return raw
    .split(/\n|;/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => {
      if (l.startsWith("=")) return { family: l.slice(1).trim(), given: "", org: true };
      if (l.includes(",")) {
        const [f, ...g] = l.split(",");
        return { family: f.trim(), given: g.join(" ").trim() };
      }
      const parts = l.split(/\s+/);
      if (parts.length === 1) return { family: parts[0], given: "" };
      // Keep particles with the family name: "Ludwig van Beethoven" -> family "van Beethoven".
      let k = parts.length - 1;
      while (k > 1 && /^(van|von|der|de|del|da|di|la|le|du|bin|al|ibn)$/i.test(parts[k - 1])) k--;
      return { family: parts.slice(k).join(" "), given: parts.slice(0, k).join(" ") };
    });
}

/** "John Ronald Reuel" -> "J. R. R." (hyphenated names keep the hyphen: "Jean-Paul" -> "J.-P."). */
function initials(given: string, dots = true, space = true): string {
  const parts = given.split(/\s+/).filter(Boolean);
  const one = (p: string) =>
    p
      .split("-")
      .map((x) => (x.endsWith(".") && x.length <= 3 ? x.replace(".", "") : x[0]?.toUpperCase() ?? ""))
      .map((x) => (dots ? x + "." : x))
      .join("-");
  return parts.map(one).join(dots && space ? " " : "");
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const MLA_MON = ["Jan.", "Feb.", "Mar.", "Apr.", "May", "June", "July", "Aug.", "Sept.", "Oct.", "Nov.", "Dec."];
const VAN_MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function ymd(s: string): { y: number; m: number; d: number } | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s.trim());
  return m ? { y: +m[1], m: +m[2], d: +m[3] } : null;
}

const end = (s: string, p = ".") => (!s ? "" : /[.?!]$/.test(s.trim()) ? s.trim() : s.trim() + p);
const ord = (n: string) => {
  const v = parseInt(n, 10);
  if (!v || String(v) !== n.trim()) return n;
  const suf = v % 100 >= 11 && v % 100 <= 13 ? "th" : ({ 1: "st", 2: "nd", 3: "rd" } as Record<number, string>)[v % 10] ?? "th";
  return `${v}${suf}`;
};
const doiUrl = (d: string) => {
  const x = d.trim().replace(/^https?:\/\/(dx\.)?doi\.org\//i, "").replace(/^doi:\s*/i, "");
  return x ? `https://doi.org/${x}` : "";
};
const pagesDash = (p: string) => p.trim().replace(/\s*[-–]\s*/, "–");

/** Sentence case for APA titles: lower-case words after the first, except a word after a colon, acronyms and words with inner capitals. */
export function sentenceCase(s: string): string {
  let first = true;
  return s.replace(/[A-Za-z][\w'’-]*/g, (w, off: number) => {
    const before = s.slice(0, off);
    const afterColon = /[:?!.]\s*$/.test(before);
    const keep = /^[A-Z0-9]{2,}$/.test(w) || /[a-z][A-Z]/.test(w);
    const out = first || afterColon ? w[0].toUpperCase() + (keep ? w.slice(1) : w.slice(1)) : keep ? w : w.toLowerCase();
    first = false;
    return out;
  });
}

function listJoin(xs: string[], and: string, serial = true): string {
  if (xs.length <= 1) return xs[0] ?? "";
  if (xs.length === 2) return `${xs[0]} ${and} ${xs[1]}`;
  return `${xs.slice(0, -1).join(", ")}${serial ? "," : ""} ${and} ${xs[xs.length - 1]}`;
}

/* ------------------------------------------------------------------ author lists */

function apaAuthors(a: Author[]): string {
  const one = (x: Author) => (x.org || !x.given ? x.family : `${x.family}, ${initials(x.given)}`);
  if (!a.length) return "";
  if (a.length === 1) return one(a[0]);
  if (a.length <= 20) return `${a.slice(0, -1).map(one).join(", ")}, & ${one(a[a.length - 1])}`;
  return `${a.slice(0, 19).map(one).join(", ")}, . . . ${one(a[a.length - 1])}`;
}
function mlaAuthors(a: Author[]): string {
  const first = (x: Author) => (x.org || !x.given ? x.family : `${x.family}, ${x.given}`);
  const plain = (x: Author) => (x.org || !x.given ? x.family : `${x.given} ${x.family}`);
  if (!a.length) return "";
  if (a.length === 1) return first(a[0]);
  if (a.length === 2) return `${first(a[0])}, and ${plain(a[1])}`;
  return `${first(a[0])}, et al.`;
}
function chicagoAuthors(a: Author[]): string {
  const first = (x: Author) => (x.org || !x.given ? x.family : `${x.family}, ${x.given}`);
  const plain = (x: Author) => (x.org || !x.given ? x.family : `${x.given} ${x.family}`);
  if (!a.length) return "";
  if (a.length === 1) return first(a[0]);
  const list = a.length > 10 ? a.slice(0, 7) : a;
  const names = [first(list[0]), ...list.slice(1).map(plain)];
  if (a.length === 2) return `${names[0]}, and ${names[1]}`;
  return a.length > 10 ? `${names.join(", ")}, et al.` : listJoin(names, "and");
}
function harvardAuthors(a: Author[]): string {
  const one = (x: Author) => (x.org || !x.given ? x.family : `${x.family}, ${initials(x.given, true, false)}`);
  if (!a.length) return "";
  if (a.length >= 4) return `${one(a[0])} et al.`;
  return listJoin(a.map(one), "and", false);
}
function vancouverAuthors(a: Author[]): string {
  const one = (x: Author) => (x.org || !x.given ? x.family : `${x.family} ${initials(x.given, false)}`);
  if (!a.length) return "";
  if (a.length > 6) return `${a.slice(0, 6).map(one).join(", ")}, et al`;
  return a.map(one).join(", ");
}

/* ------------------------------------------------------------------ in-text */

function citeNames(a: Author[], style: Style, and: string): string {
  const f = (x: Author) => x.family;
  if (!a.length) return "";
  if (a.length === 1) return f(a[0]);
  if (a.length === 2) return `${f(a[0])} ${and} ${f(a[1])}`;
  if (style === "chicago" && a.length === 3) return `${f(a[0])}, ${f(a[1])}, and ${f(a[2])}`;
  if (style === "harvard" && a.length === 3) return `${f(a[0])}, ${f(a[1])} and ${f(a[2])}`;
  return `${f(a[0])} et al.`;
}

/* ------------------------------------------------------------------ main */

export function format(src: Source, style: Style, opts: { sentence?: boolean; n?: number } = {}): Out {
  const A = parseAuthors(src.authors);
  const year = src.year.trim() || (ymd(src.date)?.y ? String(ymd(src.date)!.y) : "");
  const nd = style === "apa" ? "n.d." : style === "mla" ? "" : "n.d.";
  const Y = year || nd;
  const title = src.title.trim();
  const titleApa = opts.sentence ? sentenceCase(title) : title;
  const cont = src.container.trim();
  const doi = doiUrl(src.doi);
  const link = doi || src.url.trim();
  const pd = ymd(src.date),
    ad = ymd(src.accessed);
  const ed = src.edition.trim();
  const edNum = ed && /^\d+$/.test(ed) ? ord(ed) : ed;
  const vol = src.volume.trim(),
    iss = src.issue.trim(),
    pages = pagesDash(src.pages);
  const pub = src.publisher.trim(),
    place = src.place.trim();
  const titleOrFirst = A.length ? null : title; // with no author, the title moves to the front
  const r: Run[] = [];
  const t = (text: string, i?: boolean) => text && r.push({ text, i });

  switch (style) {
    case "apa": {
      const who = A.length ? end(apaAuthors(A)) + " " : "";
      const dateStr = src.kind === "website" && pd ? `(${pd.y}, ${MONTHS[pd.m - 1]} ${pd.d}).` : `(${Y}).`;
      if (src.kind === "journal") {
        if (who) t(who);
        if (!who) t(`${end(titleApa)} `);
        t(`${dateStr} `);
        if (who) t(`${end(titleApa)} `);
        if (cont) t(cont + (vol ? ", " : ""), true);
        if (vol) t(vol, true);
        if (iss) t(`(${iss})`);
        if (pages) t(`, ${pages}`);
        t(". ");
        if (link) t(link);
      } else if (src.kind === "book") {
        if (who) t(who);
        if (!who) t(titleApa + (edNum ? ` (${edNum} ed.)` : "") + ". ", true);
        t(`${dateStr} `);
        if (who) {
          t(titleApa, true);
          t((edNum ? ` (${edNum} ed.)` : "") + ". ");
        }
        if (pub) t(end(pub) + " ");
        if (link) t(link);
      } else {
        if (who) t(who);
        if (!who) t(end(titleApa) + " ", true);
        t(`${dateStr} `);
        if (who) t(end(titleApa) + " ", true);
        // The site name is left out when it is the same as the author.
        if (cont && !(A.length === 1 && A[0].family === cont)) t(end(cont) + " ");
        if (link) t(link);
      }
      const names = A.length ? citeNames(A, style, "&") : `${src.kind === "book" || src.kind === "website" ? "" : ""}${title.split(/\s+/).slice(0, 4).join(" ")}`;
      return { entry: tidy(r), inText: `(${names}, ${Y})`, narrative: A.length ? `${citeNames(A, style, "and")} (${Y})` : `${names} (${Y})` };
    }
    case "mla": {
      const who = A.length ? end(mlaAuthors(A)) + " " : "";
      if (who) t(who);
      if (src.kind === "book") {
        t(title, true);
        t(". ");
        const bits = [edNum ? `${edNum} ed.` : "", pub, year].filter(Boolean);
        t(end(bits.join(", ")));
        if (link) t(` ${link}.`);
      } else {
        t(`“${end(title)}” `);
        if (cont) t(cont, true);
        const bits: string[] = [];
        if (src.kind === "journal") {
          if (vol) bits.push(`vol. ${vol}`);
          if (iss) bits.push(`no. ${iss}`);
          if (year) bits.push(year);
          if (pages) bits.push(`${/[–-]/.test(pages) ? "pp." : "p."} ${pages}`);
          if (link) bits.push(link);
        } else {
          if (pd) bits.push(`${pd.d} ${MLA_MON[pd.m - 1]} ${pd.y}`);
          else if (year) bits.push(year);
          if (link) bits.push(link.replace(/^https?:\/\//, ""));
        }
        t((cont && bits.length ? ", " : "") + end(bits.join(", ")));
        if (src.kind === "website" && ad) t(` Accessed ${ad.d} ${MLA_MON[ad.m - 1]} ${ad.y}.`);
      }
      const names = A.length ? citeNames(A, style, "and") : `“${title.split(/\s+/).slice(0, 3).join(" ")}”`;
      return { entry: tidy(r), inText: `(${names}${pages && src.kind !== "website" ? " " + pages.split("–")[0] : ""})`, narrative: A.length ? names : `${names}` };
    }
    case "chicago": {
      const who = A.length ? end(chicagoAuthors(A)) + " " : "";
      if (who) t(who);
      const note: Run[] = [];
      const n = (text: string, i?: boolean) => text && note.push({ text, i });
      const pn = (x: Author) => (x.org || !x.given ? x.family : `${x.given} ${x.family}`);
      const plainNames = A.length > 3 ? `${pn(A[0])} et al.` : listJoin(A.map(pn), "and");
      if (plainNames) n(plainNames + ", ");
      if (src.kind === "book") {
        t(title, true);
        t(". ");
        if (edNum) t(`${edNum} ed. `);
        t(end([place && pub ? `${place}: ${pub}` : pub || place, year].filter(Boolean).join(", ")));
        if (link) t(` ${link}.`);
        n(title, true);
        n(` (${[place && pub ? `${place}: ${pub}` : pub || place, year].filter(Boolean).join(", ")})`);
        n(".");
      } else if (src.kind === "journal") {
        t(`“${end(title)}” `);
        if (cont) t(cont, true);
        t(`${vol ? " " + vol : ""}${iss ? `, no. ${iss}` : ""}${year ? ` (${year})` : ""}${pages ? `: ${pages}` : ""}.`);
        if (link) t(` ${link}.`);
        n(`“${title},” `);
        n(cont, true);
        n(`${vol ? " " + vol : ""}${iss ? `, no. ${iss}` : ""}${year ? ` (${year})` : ""}${pages ? `: ${pages}` : ""}${link ? `, ${link}` : ""}.`);
      } else {
        t(`“${end(title)}” `);
        const when = pd ? `${MONTHS[pd.m - 1]} ${pd.d}, ${pd.y}` : ad ? `Accessed ${MONTHS[ad.m - 1]} ${ad.d}, ${ad.y}` : year;
        t(end([cont, when].filter(Boolean).join(", ")));
        if (link) t(` ${link}.`);
        n(`“${title},” `);
        n(`${[cont, when, link].filter(Boolean).join(", ")}.`);
      }
      const names = A.length ? citeNames(A, style, "and") : `“${title.split(/\s+/).slice(0, 4).join(" ")}”`;
      return { entry: tidy(r), inText: `(${names} ${Y})`, narrative: `${names} (${Y})`, note: tidy(note) };
    }
    case "harvard": {
      const who = A.length ? harvardAuthors(A) + " " : "";
      if (who) t(who);
      else if (titleOrFirst) {
        t(title, src.kind !== "journal");
        t(" ");
      }
      t(`(${Y}) `);
      const acc = ad ? ` (Accessed: ${ad.d} ${MONTHS[ad.m - 1]} ${ad.y})` : "";
      if (src.kind === "book") {
        if (who) t(title, true);
        t(". ");
        if (edNum) t(`${edNum} edn. `);
        t(end(place && pub ? `${place}: ${pub}` : pub || place));
        if (link) t(` Available at: ${link}${acc}.`);
      } else if (src.kind === "journal") {
        if (who) t(`‘${title}’, `);
        if (cont) t(cont, true);
        t(`${vol ? `, ${vol}` : ""}${iss ? `(${iss})` : ""}${pages ? `, pp. ${pages}` : ""}.`);
        if (link) t(` Available at: ${link}${acc}.`);
      } else {
        if (who) t(title, true);
        t(". ");
        if (link) t(`Available at: ${link}${acc}.`);
      }
      const names = A.length ? citeNames(A, style, "and") : title.split(/\s+/).slice(0, 4).join(" ");
      return { entry: tidy(r), inText: `(${names}, ${Y})`, narrative: `${names} (${Y})` };
    }
    case "vancouver": {
      const who = A.length ? end(vancouverAuthors(A)) + " " : "";
      if (opts.n) t(`${opts.n}. `);
      if (who) t(who);
      if (src.kind === "book") {
        t(end(title) + " ");
        if (edNum) t(`${edNum} ed. `);
        t(`${[place, pub].filter(Boolean).join(": ")}${year ? `; ${year}` : ""}.`);
      } else if (src.kind === "journal") {
        t(end(title) + " ");
        t(`${cont ? end(cont) : ""} ${year}${vol ? `;${vol}` : ""}${iss ? `(${iss})` : ""}${pages ? `:${pages.replace("–", "-")}` : ""}.`);
        if (doi) t(` doi:${doi.replace("https://doi.org/", "")}`);
      } else {
        t(`${title} [Internet]. `);
        if (cont) t(`${cont}; `);
        t(`${year || "[date unknown]"}`);
        if (ad) t(` [cited ${ad.y} ${VAN_MON[ad.m - 1]} ${ad.d}]`);
        t(". ");
        if (link) t(`Available from: ${link}`);
      }
      const n = opts.n ?? 1;
      return { entry: tidy(r), inText: `[${n}]`, narrative: `${A.length ? citeNames(A, style, "and") : title} [${n}]` };
    }
  }
}

/** Merge adjacent runs and fix double spaces and punctuation. */
function tidy(r: Run[]): Run[] {
  const out: Run[] = [];
  for (const x of r) {
    if (!x.text) continue;
    const last = out[out.length - 1];
    if (last && !!last.i === !!x.i) last.text += x.text;
    else out.push({ ...x });
  }
  for (const x of out) x.text = x.text.replace(/\s{2,}/g, " ").replace(/\.\./g, ".").replace(/,\./g, ".");
  if (out.length) out[out.length - 1].text = out[out.length - 1].text.trimEnd();
  return out;
}

export const plainText = (r: Run[]) => r.map((x) => x.text).join("");
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
export const htmlText = (r: Run[]) => r.map((x) => (x.i ? `<i>${esc(x.text)}</i>` : esc(x.text))).join("");

/** Alphabetical order for the reference list (Vancouver keeps the order of citation). */
export function sortKey(s: Source) {
  const a = parseAuthors(s.authors)[0];
  return ((a ? a.family : s.title.replace(/^(the|a|an)\s+/i, "")) + " " + s.year).toLowerCase();
}
