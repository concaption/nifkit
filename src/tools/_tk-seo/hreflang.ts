// hreflang value checks shared by the hreflang generator and the on-page SEO checker.
// Google reads hreflang as an ISO 639-1 language, optionally a script (ISO 15924) and an ISO 3166-1 alpha-2 region,
// or "x-default". Values are case-insensitive; the conventional form is "en-GB", "zh-Hant-TW".

const LANGS = new Set(
  "aa ab ae af ak am an ar as av ay az ba be bg bh bi bm bn bo br bs ca ce ch co cr cs cu cv cy da de dv dz ee el en eo es et eu fa ff fi fj fo fr fy ga gd gl gn gu gv ha he hi ho hr ht hu hy hz ia id ie ig ii ik io is it iu ja jv ka kg ki kj kk kl km kn ko kr ks ku kv kw ky la lb lg li ln lo lt lu lv mg mh mi mk ml mn mr ms mt my na nb nd ne ng nl nn no nr nv ny oc oj om or os pa pi pl ps pt qu rm rn ro ru rw sa sc sd se sg si sk sl sm sn so sq sr ss st su sv sw ta te tg th ti tk tl tn to tr ts tt tw ty ug uk ur uz ve vi vo wa wo xh yi yo za zh zu".split(" "),
);
const REGIONS = new Set(
  "AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS XK YE YT ZA ZM ZW".split(" "),
);
/** Country codes people type as a language, and the language they usually mean. */
const COUNTRY_AS_LANG: Record<string, string> = { jp: "ja", cn: "zh", kr: "ko", gr: "el", dk: "da", se: "sv", cz: "cs", ua: "uk", gb: "en", us: "en", vn: "vi", il: "he", ir: "fa", in: "hi", br: "pt", mx: "es", at: "de", ch: "de", rs: "sr", ee: "et", si: "sl", by: "be", kz: "kk", gl: "kl", al: "sq", me: "sr", ba: "bs", my: "ms", pk: "ur" };

export type HreflangIssue =
  | "empty"
  | "format"
  | "underscore"
  | "uk"
  | "unknownLang"
  | "countryAsLang"
  | "unknownRegion"
  | "numericRegion"
  | "unknownScript";

export type HreflangCheck = { value: string; ok: boolean; issue?: HreflangIssue; fix?: string; normalized: string };

/** Check one hreflang value. `normalized` is the conventional spelling (lowercase language, Title script, UPPER region). */
export function checkHreflang(raw: string): HreflangCheck {
  const value = raw.trim();
  if (!value) return { value, ok: false, issue: "empty", normalized: "" };
  if (value.toLowerCase() === "x-default") return { value, ok: true, normalized: "x-default" };
  if (value.includes("_")) {
    const fix = checkHreflang(value.replace(/_/g, "-")).normalized;
    return { value, ok: false, issue: "underscore", fix, normalized: fix };
  }
  const parts = value.split("-");
  if (parts.length > 3 || parts.some((p) => !/^[a-z0-9]+$/i.test(p))) return { value, ok: false, issue: "format", normalized: value };
  const lang = parts[0].toLowerCase();
  let script = "";
  let region = "";
  for (const p of parts.slice(1)) {
    if (/^[a-z]{4}$/i.test(p) && !script && !region) script = p[0].toUpperCase() + p.slice(1).toLowerCase();
    else if (!region) region = p.toUpperCase();
    else return { value, ok: false, issue: "format", normalized: value };
  }
  const normalized = [lang, script, region].filter(Boolean).join("-");
  if (!LANGS.has(lang)) {
    const guess = COUNTRY_AS_LANG[lang];
    if (guess) {
      const fix = [guess, script, region || lang.toUpperCase()].filter(Boolean).join("-");
      return { value, ok: false, issue: "countryAsLang", fix, normalized };
    }
    return { value, ok: false, issue: lang.length === 2 ? "unknownLang" : "format", normalized };
  }
  if (region) {
    if (region === "UK") {
      const fix = [lang, script, "GB"].filter(Boolean).join("-");
      return { value, ok: false, issue: "uk", fix, normalized };
    }
    if (/^\d{3}$/.test(region)) return { value, ok: false, issue: "numericRegion", normalized };
    if (!REGIONS.has(region)) return { value, ok: false, issue: "unknownRegion", normalized };
  }
  if (script && !/^(Latn|Cyrl|Arab|Hans|Hant|Deva|Grek|Hebr|Jpan|Kore|Thai|Beng|Taml|Telu|Guru|Gujr|Knda|Mlym|Orya|Sinh|Ethi|Geor|Armn|Khmr|Laoo|Mymr|Tibt|Mong|Syrc|Thaa)$/.test(script)) {
    return { value, ok: false, issue: "unknownScript", normalized };
  }
  return { value, ok: true, normalized };
}

export type AltLink = { hreflang: string; href: string };

export type SetIssue = { kind: "duplicateLang" | "duplicateUrl" | "noXDefault" | "relativeUrl" | "badUrl" | "noSelf" | "langWithoutGeneric"; detail: string };

/** Checks across one page's set of alternates. `self` is that page's own URL, when known. */
export function checkSet(links: AltLink[], self?: string): SetIssue[] {
  const out: SetIssue[] = [];
  const seen = new Map<string, number>();
  const urls = new Map<string, string[]>();
  for (const l of links) {
    const n = checkHreflang(l.hreflang).normalized.toLowerCase();
    if (n) seen.set(n, (seen.get(n) ?? 0) + 1);
    if (!/^https?:\/\//i.test(l.href)) out.push({ kind: l.href ? "relativeUrl" : "badUrl", detail: `${l.hreflang}: ${l.href || "-"}` });
    else {
      try {
        new URL(l.href);
      } catch {
        out.push({ kind: "badUrl", detail: l.href });
      }
    }
    if (l.href) urls.set(l.href, [...(urls.get(l.href) ?? []), l.hreflang]);
  }
  for (const [k, n] of seen) if (n > 1) out.push({ kind: "duplicateLang", detail: k });
  for (const [u, ls] of urls) if (ls.length > 1 && !ls.some((x) => x.toLowerCase() === "x-default")) out.push({ kind: "duplicateUrl", detail: `${u} (${ls.join(", ")})` });
  if (links.length && !seen.has("x-default")) out.push({ kind: "noXDefault", detail: "" });
  if (self && links.length && !links.some((l) => sameUrl(l.href, self))) out.push({ kind: "noSelf", detail: self });
  // "en-GB" without any plain "en" or x-default leaves English speakers elsewhere without a match.
  const langs = new Set([...seen.keys()].map((k) => k.split("-")[0]));
  for (const lang of langs) {
    if (lang === "x") continue;
    const hasGeneric = seen.has(lang);
    const regional = [...seen.keys()].filter((k) => k.startsWith(lang + "-"));
    if (!hasGeneric && regional.length && !seen.has("x-default")) out.push({ kind: "langWithoutGeneric", detail: lang });
  }
  return out;
}

export function sameUrl(a: string, b: string) {
  const n = (u: string) => u.trim().replace(/#.*$/, "").replace(/\/+$/, "").toLowerCase();
  return n(a) === n(b);
}
