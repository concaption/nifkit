// Company name -> casual name for personalization ("The Harbour Tea Company Ltd" -> "Harbour Tea Company").
import { COMPANY_SUFFIXES, SOFT_SUFFIXES } from "./data";
import { stripEmoji } from "./names";

export type CompanyOpts = { legal: boolean; the: boolean; tagline: boolean; brackets: boolean; caps: boolean; domain: boolean; aggressive: boolean; country: string };

const KEEP_CAPS = new Set(["usa", "uk", "us", "eu", "ai", "it", "hr", "pr", "tv", "bbq", "llp", "ibm", "hp", "3m", "abc", "nbc", "cbs", "bmw", "ups", "dhl", "ge", "ny", "nyc", "la", "sf", "dc", "seo", "crm", "erp", "saas", "b2b", "b2c", "api", "gmbh"]);
const TLD = /^([a-z0-9][a-z0-9-]*)\.(com|io|co|net|org|ai|app|dev|tech|so|xyz|biz|us|uk|co\.uk|de|fr|es|it|nl|ca|au|com\.au|in|me|ly|gg|tv|cc|agency|studio|digital|store|shop)$/i;

const keyOf = (w: string) => w.toLowerCase().replace(/[.,]/g, "").trim();

let cache: { country: string; set: Set<string>; maxWords: number } | null = null;
function suffixSet(country: string, aggressive: boolean) {
  const id = `${country}|${aggressive}`;
  if (cache?.country === id) return cache;
  const lists = country === "all" ? Object.entries(COMPANY_SUFFIXES).filter(([k]) => k !== "other").map(([, v]) => v) : [COMPANY_SUFFIXES[country] ?? []];
  const set = new Set(lists.flat().map((s) => s.replace(/[.,]/g, "")));
  if (aggressive) for (const s of SOFT_SUFFIXES) set.add(s);
  const maxWords = Math.max(...[...set].map((s) => s.split(" ").length));
  cache = { country: id, set, maxWords };
  return cache;
}

function titleWord(w: string) {
  const k = w.toLowerCase();
  if (KEEP_CAPS.has(k.replace(/[^a-z0-9]/g, ""))) return w.toUpperCase();
  if (/^(and|of|the|for|de|la|du|von|van|y|e|&)$/.test(k)) return k;
  return w
    .toLowerCase()
    .split(/([-'’/])/)
    .map((p) => (p.length ? p.charAt(0).toLocaleUpperCase() + p.slice(1) : p))
    .join("");
}

export function cleanCompany(raw: string, o: CompanyOpts): string {
  let s = (raw ?? "").replace(/\s+/g, " ").trim();
  if (!s) return s;
  s = stripEmoji(s).trim();
  if (o.brackets) s = s.replace(/\s*[([{][^)\]}]*[)\]}]\s*/g, " ").trim();
  if (o.tagline) s = s.split(/\s[|•·–—-]\s|\s?\|\s?|:\s|\s\/\/\s/)[0].trim();
  if (o.domain) {
    const m = TLD.exec(s.split(" ")[0]);
    if (m && (s.split(" ").length === 1 || o.legal)) s = [m[1].replace(/-/g, " "), ...s.split(" ").slice(1)].join(" ");
  }
  if (o.legal) {
    const { set, maxWords } = suffixSet(o.country, o.aggressive);
    let words = s.split(" ");
    let changed = true;
    while (changed && words.length > 1) {
      changed = false;
      for (let n = Math.min(maxWords, words.length - 1); n >= 1; n--) {
        const tail = words.slice(words.length - n);
        const key = keyOf(tail.join(" "));
        if (!set.has(key)) continue;
        // Very short suffixes (SA, AS, AB, Co) only count when written like a legal form.
        const raw = tail.join(" ");
        if (key.replace(/\s/g, "").length <= 2 && key !== "co" && !(raw === raw.toUpperCase() || raw.includes(".") || /,\s*$/.test(words[words.length - n - 1] ?? ""))) continue;
        words = words.slice(0, words.length - n);
        // Drop dangling joiners: "Smith &", "Acme,", "Foo -".
        while (words.length > 1 && /^[&,+-]$|^and$/i.test(words[words.length - 1])) words.pop();
        words[words.length - 1] = words[words.length - 1].replace(/[,;]+$/, "");
        changed = true;
        break;
      }
    }
    s = words.join(" ").replace(/[,\s]+$/, "");
  }
  if (o.the && /^the\s+\S/i.test(s)) s = s.replace(/^the\s+/i, "");
  if (o.caps) {
    const letters = s.replace(/[^\p{L}]/gu, "");
    const allUpper = letters.length > 4 && letters === letters.toUpperCase() && letters !== letters.toLowerCase();
    const allLower = letters.length > 1 && letters === letters.toLowerCase() && letters !== letters.toUpperCase();
    if (allUpper || allLower) s = s.split(" ").map((w, i) => (i === 0 ? titleWord(w).charAt(0).toUpperCase() + titleWord(w).slice(1) : titleWord(w))).join(" ");
  }
  return s.trim() || (raw ?? "").trim();
}
