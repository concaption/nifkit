// On-page SEO checks on pasted HTML (parsed with DOMParser, nothing is fetched). Each check returns a message key
// and values; the tool turns them into text. Weights add up the 0-100 score; checks that do not apply are not scored.
import { checkHreflang, checkSet } from "./hreflang";
import { textWidth } from "./serp";

export type Level = "pass" | "warn" | "fail";
export type Group = "basics" | "content" | "links" | "social" | "tech";
export type CheckResult = { id: string; group: Group; level: Level | "info"; weight: number; msg: string; vars?: Record<string, string | number>; list?: string[] };
export type Heading = { level: number; text: string; skipped: boolean };
export type LinkInfo = { text: string; href: string; kind: "internal" | "external" | "anchor" | "other"; rel: string };
export type Report = { checks: CheckResult[]; score: number; headings: Heading[]; links: LinkInfo[]; images: { src: string; alt: string | null }[]; words: number };

const clean = (s: string | null | undefined) => (s ?? "").replace(/\s+/g, " ").trim();
const len = (s: string) => Array.from(s).length;

function wordCount(text: string): number {
  if (!text.trim()) return 0;
  const Seg = (Intl as unknown as { Segmenter?: new (l?: string, o?: { granularity: string }) => { segment(s: string): Iterable<{ isWordLike?: boolean }> } }).Segmenter;
  if (Seg) {
    let n = 0;
    for (const s of new Seg(undefined, { granularity: "word" }).segment(text)) if (s.isWordLike) n++;
    return n;
  }
  return text.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
}

function hostOf(u: string): string {
  try {
    return new URL(u).host.toLowerCase();
  } catch {
    return "";
  }
}

export function analyze(html: string, opts: { keyword?: string; pageUrl?: string } = {}): Report {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const checks: CheckResult[] = [];
  const add = (r: CheckResult) => checks.push(r);
  const meta = (sel: string) => doc.querySelector<HTMLMetaElement>(sel)?.getAttribute("content")?.trim() ?? "";
  const canonEls = [...doc.querySelectorAll<HTMLLinkElement>('link[rel~="canonical" i]')];
  const canonical = canonEls[0]?.getAttribute("href")?.trim() ?? "";
  const pageUrl = opts.pageUrl?.trim() || (/^https?:\/\//i.test(canonical) ? canonical : "");
  const site = hostOf(pageUrl);

  // Title
  const titles = [...doc.querySelectorAll("head title, title")];
  const title = clean(titles[0]?.textContent);
  const titleW = Math.round(textWidth(title, 20));
  if (!title) add({ id: "title", group: "basics", level: "fail", weight: 10, msg: "titleMissing" });
  else if (titles.length > 1) add({ id: "title", group: "basics", level: "warn", weight: 10, msg: "titleMany", vars: { n: titles.length } });
  else if (len(title) < 30) add({ id: "title", group: "basics", level: "warn", weight: 10, msg: "titleShort", vars: { n: len(title), w: titleW, text: title } });
  else if (titleW > 600) add({ id: "title", group: "basics", level: "warn", weight: 10, msg: "titleLong", vars: { n: len(title), w: titleW, text: title } });
  else add({ id: "title", group: "basics", level: "pass", weight: 10, msg: "titleOk", vars: { n: len(title), w: titleW, text: title } });

  // Meta description
  const descs = doc.querySelectorAll('meta[name="description" i]');
  const desc = meta('meta[name="description" i]');
  const descW = Math.round(textWidth(desc, 14));
  if (!desc) add({ id: "desc", group: "basics", level: "fail", weight: 8, msg: "descMissing" });
  else if (descs.length > 1) add({ id: "desc", group: "basics", level: "warn", weight: 8, msg: "descMany", vars: { n: descs.length } });
  else if (len(desc) < 70) add({ id: "desc", group: "basics", level: "warn", weight: 8, msg: "descShort", vars: { n: len(desc), w: descW } });
  else if (descW > 920) add({ id: "desc", group: "basics", level: "warn", weight: 8, msg: "descLong", vars: { n: len(desc), w: descW } });
  else add({ id: "desc", group: "basics", level: "pass", weight: 8, msg: "descOk", vars: { n: len(desc), w: descW } });

  // Headings
  const hs = [...doc.body.querySelectorAll("h1, h2, h3, h4, h5, h6")];
  const headings: Heading[] = [];
  let prev = 0;
  for (const h of hs) {
    const level = +h.tagName[1];
    headings.push({ level, text: clean(h.textContent) || "(empty)", skipped: prev > 0 && level > prev + 1 });
    prev = level;
  }
  const h1s = headings.filter((h) => h.level === 1);
  if (!h1s.length) add({ id: "h1", group: "basics", level: "fail", weight: 8, msg: "h1Missing" });
  else if (h1s.length > 1) add({ id: "h1", group: "basics", level: "warn", weight: 8, msg: "h1Many", vars: { n: h1s.length }, list: h1s.map((h) => h.text) });
  else add({ id: "h1", group: "basics", level: "pass", weight: 8, msg: "h1Ok", vars: { text: h1s[0].text } });
  const skips = headings.filter((h) => h.skipped);
  const emptyH = headings.filter((h) => h.text === "(empty)").length;
  if (headings.length > 1)
    add(
      skips.length || emptyH
        ? { id: "outline", group: "content", level: "warn", weight: 4, msg: skips.length ? "outlineSkip" : "outlineEmpty", vars: { n: skips.length || emptyH }, list: skips.map((h) => `H${h.level}: ${h.text}`) }
        : { id: "outline", group: "content", level: "pass", weight: 4, msg: "outlineOk", vars: { n: headings.length } },
    );

  // Body text
  const body = doc.body.cloneNode(true) as HTMLElement;
  body.querySelectorAll("script, style, noscript, template, svg, iframe").forEach((n) => n.remove());
  const text = clean(body.textContent);
  const words = wordCount(text);
  add({ id: "words", group: "content", level: words >= 300 ? "pass" : words >= 100 ? "warn" : "fail", weight: 6, msg: words >= 300 ? "wordsOk" : "wordsFew", vars: { n: words } });

  // Keyword
  const kw = clean(opts.keyword).toLowerCase();
  if (kw) {
    const inTitle = title.toLowerCase().includes(kw);
    const inDesc = desc.toLowerCase().includes(kw);
    const inH1 = h1s.some((h) => h.text.toLowerCase().includes(kw));
    const first = text.split(/\s+/).slice(0, 100).join(" ").toLowerCase().includes(kw);
    const esc = kw.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const count = (text.toLowerCase().match(new RegExp(esc, "g")) ?? []).length;
    const density = words ? +(((count * Math.max(1, kw.split(/\s+/).length)) / words) * 100).toFixed(2) : 0;
    const hits = [inTitle, inH1, first].filter(Boolean).length;
    const where = [inTitle && "title", inDesc && "description", inH1 && "H1", first && "first100"].filter(Boolean) as string[];
    add({ id: "keyword", group: "content", level: hits === 3 ? (density > 4 ? "warn" : "pass") : hits ? "warn" : "fail", weight: 8, msg: density > 4 ? "kwStuffed" : hits === 3 ? "kwOk" : hits ? "kwPartial" : "kwMissing", vars: { n: count, d: density }, list: where });
  }

  // Images
  const imgs = [...doc.body.querySelectorAll("img")].map((i) => ({ src: i.getAttribute("src") ?? i.getAttribute("data-src") ?? "", alt: i.getAttribute("alt") }));
  const noAlt = imgs.filter((i) => i.alt === null);
  const emptyAlt = imgs.filter((i) => i.alt !== null && !i.alt.trim()).length;
  if (imgs.length)
    add(
      noAlt.length
        ? { id: "alt", group: "content", level: noAlt.length / imgs.length > 0.25 ? "fail" : "warn", weight: 6, msg: "altMissing", vars: { n: noAlt.length, total: imgs.length }, list: noAlt.map((i) => i.src || "(no src)") }
        : { id: "alt", group: "content", level: "pass", weight: 6, msg: emptyAlt ? "altOkEmpty" : "altOk", vars: { total: imgs.length, e: emptyAlt } },
    );
  else add({ id: "alt", group: "content", level: "info", weight: 0, msg: "altNone" });

  // Links
  const links: LinkInfo[] = [...doc.body.querySelectorAll<HTMLAnchorElement>("a[href]")].map((a) => {
    const href = a.getAttribute("href")!.trim();
    const label = clean(a.textContent) || clean(a.getAttribute("aria-label")) || clean(a.querySelector("img")?.getAttribute("alt"));
    let kind: LinkInfo["kind"] = "other";
    if (href.startsWith("#")) kind = "anchor";
    else if (/^(mailto|tel|javascript):/i.test(href)) kind = "other";
    else if (/^(https?:)?\/\//i.test(href)) kind = site && hostOf(href.startsWith("//") ? "https:" + href : href).replace(/^www\./, "") === site.replace(/^www\./, "") ? "internal" : "external";
    else kind = "internal";
    return { text: label, href, kind, rel: a.getAttribute("rel") ?? "" };
  });
  const internal = links.filter((l) => l.kind === "internal").length;
  const external = links.filter((l) => l.kind === "external").length;
  const noText = links.filter((l) => !l.text && l.kind !== "anchor");
  const jsLinks = links.filter((l) => /^javascript:/i.test(l.href) || l.href === "#");
  if (!links.length) add({ id: "links", group: "links", level: "warn", weight: 4, msg: "linksNone" });
  else if (noText.length || jsLinks.length) add({ id: "links", group: "links", level: "warn", weight: 4, msg: noText.length ? "linksNoText" : "linksJs", vars: { n: noText.length || jsLinks.length, i: internal, e: external }, list: (noText.length ? noText : jsLinks).map((l) => l.href) });
  else add({ id: "links", group: "links", level: internal ? "pass" : "warn", weight: 4, msg: internal ? "linksOk" : "linksNoInternal", vars: { i: internal, e: external } });

  // Canonical
  if (!canonEls.length) add({ id: "canonical", group: "tech", level: "warn", weight: 6, msg: "canonMissing" });
  else if (canonEls.length > 1) add({ id: "canonical", group: "tech", level: "fail", weight: 6, msg: "canonMany", vars: { n: canonEls.length }, list: canonEls.map((l) => l.getAttribute("href") ?? "") });
  else if (!/^https?:\/\//i.test(canonical)) add({ id: "canonical", group: "tech", level: "warn", weight: 6, msg: "canonRelative", vars: { href: canonical } });
  else if (opts.pageUrl?.trim() && canonical.replace(/\/$/, "") !== opts.pageUrl.trim().replace(/\/$/, "")) add({ id: "canonical", group: "tech", level: "warn", weight: 6, msg: "canonOther", vars: { href: canonical } });
  else add({ id: "canonical", group: "tech", level: "pass", weight: 6, msg: "canonOk", vars: { href: canonical } });

  // Robots
  const robots = [meta('meta[name="robots" i]'), meta('meta[name="googlebot" i]')].join(",").toLowerCase();
  if (/noindex|none/.test(robots)) add({ id: "robots", group: "tech", level: "fail", weight: 6, msg: "noindex", vars: { v: robots.replace(/^,|,$/g, "") } });
  else if (/nofollow/.test(robots)) add({ id: "robots", group: "tech", level: "warn", weight: 6, msg: "nofollow", vars: { v: robots.replace(/^,|,$/g, "") } });
  else add({ id: "robots", group: "tech", level: "pass", weight: 6, msg: "indexable" });

  // Lang, viewport, charset, favicon
  const lang = doc.documentElement.getAttribute("lang")?.trim() ?? "";
  add(lang ? { id: "lang", group: "tech", level: checkHreflang(lang).ok ? "pass" : "warn", weight: 3, msg: checkHreflang(lang).ok ? "langOk" : "langBad", vars: { v: lang } } : { id: "lang", group: "tech", level: "warn", weight: 3, msg: "langMissing" });
  const vp = meta('meta[name="viewport" i]');
  add(vp ? { id: "viewport", group: "tech", level: /width\s*=\s*device-width/i.test(vp) ? "pass" : "warn", weight: 3, msg: /width\s*=\s*device-width/i.test(vp) ? "viewportOk" : "viewportOdd", vars: { v: vp } } : { id: "viewport", group: "tech", level: "fail", weight: 3, msg: "viewportMissing" });
  const charset = doc.querySelector("meta[charset]")?.getAttribute("charset") || (meta('meta[http-equiv="content-type" i]').match(/charset=([\w-]+)/i)?.[1] ?? "");
  add(charset ? { id: "charset", group: "tech", level: /utf-?8/i.test(charset) ? "pass" : "warn", weight: 2, msg: "charsetOk", vars: { v: charset } } : { id: "charset", group: "tech", level: "warn", weight: 2, msg: "charsetMissing" });
  const icon = doc.querySelector('link[rel~="icon" i], link[rel="shortcut icon" i], link[rel="apple-touch-icon" i]');
  add({ id: "favicon", group: "tech", level: icon ? "pass" : "warn", weight: 1, msg: icon ? "faviconOk" : "faviconMissing" });

  // hreflang
  const alts = [...doc.querySelectorAll<HTMLLinkElement>('link[rel~="alternate" i][hreflang]')].map((l) => ({ hreflang: l.getAttribute("hreflang") ?? "", href: l.getAttribute("href") ?? "" }));
  if (alts.length) {
    const bad = alts.filter((a) => !checkHreflang(a.hreflang).ok);
    const set = checkSet(alts, pageUrl || undefined);
    add(
      bad.length
        ? { id: "hreflang", group: "tech", level: "fail", weight: 4, msg: "hreflangBad", vars: { n: bad.length }, list: bad.map((b) => b.hreflang) }
        : set.length
          ? { id: "hreflang", group: "tech", level: "warn", weight: 4, msg: "hreflangSet", vars: { n: alts.length }, list: set.map((s) => s.kind + (s.detail ? ": " + s.detail : "")) }
          : { id: "hreflang", group: "tech", level: "pass", weight: 4, msg: "hreflangOk", vars: { n: alts.length } },
    );
  } else add({ id: "hreflang", group: "tech", level: "info", weight: 0, msg: "hreflangNone" });

  // Structured data
  const ld = [...doc.querySelectorAll('script[type="application/ld+json" i]')];
  const types: string[] = [];
  let ldErr = 0;
  for (const s of ld) {
    try {
      const j = JSON.parse(s.textContent ?? "");
      const walk = (v: unknown) => {
        if (Array.isArray(v)) v.forEach(walk);
        else if (v && typeof v === "object") {
          const o = v as Record<string, unknown>;
          if (o["@type"]) types.push(...([] as unknown[]).concat(o["@type"]).map(String));
          if (o["@graph"]) walk(o["@graph"]);
        }
      };
      walk(j);
    } catch {
      ldErr++;
    }
  }
  const micro = doc.querySelectorAll("[itemscope][itemtype]").length;
  if (ldErr) add({ id: "schema", group: "tech", level: "fail", weight: 3, msg: "schemaBroken", vars: { n: ldErr } });
  else if (types.length || micro) add({ id: "schema", group: "tech", level: "pass", weight: 3, msg: "schemaOk", vars: { v: [...new Set(types)].join(", ") || "microdata" } });
  else add({ id: "schema", group: "tech", level: "warn", weight: 3, msg: "schemaNone" });

  // Open Graph and X cards
  const og = ["title", "description", "image", "url"].filter((p) => !meta(`meta[property="og:${p}"], meta[name="og:${p}"]`));
  const ogImg = meta('meta[property="og:image"], meta[name="og:image"]');
  if (og.length === 4) add({ id: "og", group: "social", level: "fail", weight: 6, msg: "ogNone" });
  else if (og.length) add({ id: "og", group: "social", level: "warn", weight: 6, msg: "ogSome", list: og.map((p) => "og:" + p) });
  else if (!/^https?:\/\//i.test(ogImg)) add({ id: "og", group: "social", level: "warn", weight: 6, msg: "ogRelative", vars: { v: ogImg } });
  else add({ id: "og", group: "social", level: "pass", weight: 6, msg: "ogOk" });
  const tw = meta('meta[name="twitter:card"], meta[property="twitter:card"]');
  add({ id: "twitter", group: "social", level: tw ? "pass" : "warn", weight: 2, msg: tw ? "twOk" : "twMissing", vars: { v: tw } });

  const scored = checks.filter((c) => c.level !== "info");
  const total = scored.reduce((a, c) => a + c.weight, 0);
  const got = scored.reduce((a, c) => a + c.weight * (c.level === "pass" ? 1 : c.level === "warn" ? 0.5 : 0), 0);
  return { checks, score: total ? Math.round((got / total) * 100) : 0, headings, links, images: imgs, words };
}
