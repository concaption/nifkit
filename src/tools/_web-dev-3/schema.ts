// schema.org JSON-LD: rules used by the validator (required / recommended properties, based on
// the properties Google documents for rich results), and value checks.

export type Issue = { level: "error" | "warning" | "info"; path: string; msg: string };

type Rule = { required: string[][]; recommended: string[]; note?: string };
// Each entry in `required` is a list of alternatives: one of them must be present.
export const RULES: Record<string, Rule> = {
  Article: { required: [["headline"]], recommended: ["image", "datePublished", "dateModified", "author", "publisher"] },
  NewsArticle: { required: [["headline"]], recommended: ["image", "datePublished", "dateModified", "author", "publisher"] },
  BlogPosting: { required: [["headline"]], recommended: ["image", "datePublished", "dateModified", "author", "publisher"] },
  Product: { required: [["name"], ["offers", "review", "aggregateRating"]], recommended: ["image", "description", "sku", "brand"] },
  Offer: { required: [["price", "priceSpecification"]], recommended: ["priceCurrency", "availability", "url"] },
  AggregateOffer: { required: [["lowPrice"], ["priceCurrency"]], recommended: ["highPrice", "offerCount"] },
  AggregateRating: { required: [["ratingValue"], ["ratingCount", "reviewCount"]], recommended: ["bestRating", "worstRating"] },
  Review: { required: [["author"], ["reviewRating"]], recommended: ["datePublished", "reviewBody"] },
  Rating: { required: [["ratingValue"]], recommended: ["bestRating", "worstRating"] },
  FAQPage: { required: [["mainEntity"]], recommended: [] },
  Question: { required: [["name"], ["acceptedAnswer"]], recommended: [] },
  Answer: { required: [["text"]], recommended: [] },
  BreadcrumbList: { required: [["itemListElement"]], recommended: [] },
  ListItem: { required: [["position"]], recommended: ["name", "item"] },
  LocalBusiness: { required: [["name"], ["address"]], recommended: ["telephone", "url", "openingHoursSpecification", "geo", "image", "priceRange"] },
  Restaurant: { required: [["name"], ["address"]], recommended: ["telephone", "url", "servesCuisine", "image", "priceRange"] },
  PostalAddress: { required: [], recommended: ["streetAddress", "addressLocality", "postalCode", "addressCountry", "addressRegion"] },
  Event: { required: [["name"], ["startDate"], ["location"]], recommended: ["endDate", "eventStatus", "eventAttendanceMode", "image", "description", "offers", "organizer", "performer"] },
  Place: { required: [["address"]], recommended: ["name"] },
  VirtualLocation: { required: [["url"]], recommended: [] },
  Organization: { required: [["name"]], recommended: ["url", "logo", "sameAs", "contactPoint"] },
  Person: { required: [["name"]], recommended: ["url"] },
  WebSite: { required: [["name", "url"]], recommended: ["url", "potentialAction"] },
  WebPage: { required: [], recommended: ["name", "url"] },
  Recipe: { required: [["name"], ["image"]], recommended: ["recipeIngredient", "recipeInstructions", "author", "datePublished", "prepTime", "cookTime", "totalTime", "recipeYield", "nutrition", "aggregateRating"] },
  HowTo: { required: [["name"], ["step"]], recommended: ["image", "totalTime", "supply", "tool"] },
  VideoObject: { required: [["name"], ["thumbnailUrl"], ["uploadDate"]], recommended: ["description", "contentUrl", "embedUrl", "duration"] },
  JobPosting: { required: [["title"], ["description"], ["datePosted"], ["hiringOrganization"], ["jobLocation", "applicantLocationRequirements"]], recommended: ["validThrough", "employmentType", "baseSalary", "identifier"] },
  SoftwareApplication: { required: [["name"], ["offers"], ["aggregateRating", "review"]], recommended: ["applicationCategory", "operatingSystem"] },
  Course: { required: [["name"], ["description"]], recommended: ["provider"] },
  ImageObject: { required: [["contentUrl", "url"]], recommended: [] },
};

const DATE_PROPS = new Set(["datePublished", "dateModified", "startDate", "endDate", "uploadDate", "datePosted", "validThrough", "priceValidUntil", "dateCreated"]);
const URL_PROPS = new Set(["url", "image", "logo", "item", "sameAs", "thumbnailUrl", "contentUrl", "embedUrl"]);
const DURATION_PROPS = new Set(["prepTime", "cookTime", "totalTime", "duration"]);
const ENUMS: Record<string, string[]> = {
  availability: ["InStock", "OutOfStock", "PreOrder", "BackOrder", "Discontinued", "InStoreOnly", "LimitedAvailability", "OnlineOnly", "SoldOut", "PreSale", "Reserved", "MadeToOrder"],
  itemCondition: ["NewCondition", "UsedCondition", "RefurbishedCondition", "DamagedCondition"],
  eventStatus: ["EventScheduled", "EventCancelled", "EventMovedOnline", "EventPostponed", "EventRescheduled"],
  eventAttendanceMode: ["OfflineEventAttendanceMode", "OnlineEventAttendanceMode", "MixedEventAttendanceMode"],
};

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const has = (o: Record<string, unknown>, k: string) => o[k] !== undefined && o[k] !== null && o[k] !== "" && !(Array.isArray(o[k]) && !(o[k] as unknown[]).length);
const typesOf = (o: Record<string, unknown>): string[] => {
  const t = o["@type"];
  return (Array.isArray(t) ? t : [t]).filter((x): x is string => typeof x === "string").map((x) => x.replace(/^https?:\/\/schema\.org\//, "").replace(/^schema:/, ""));
};

/** Pull JSON-LD blocks from pasted HTML (script tags) or treat the whole input as JSON. */
export function extractBlocks(input: string): { src: string; line: number }[] {
  const re = /<script[^>]*type\s*=\s*["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script>/gi;
  const out: { src: string; line: number }[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(input))) out.push({ src: m[1], line: input.slice(0, m.index).split("\n").length });
  if (!out.length && input.trim()) out.push({ src: input, line: 1 });
  return out;
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?)?$/;
const ISO_DUR = /^P(?!$)(\d+(\.\d+)?Y)?(\d+(\.\d+)?M)?(\d+(\.\d+)?W)?(\d+(\.\d+)?D)?(T(?=\d)(\d+(\.\d+)?H)?(\d+(\.\d+)?M)?(\d+(\.\d+)?S)?)?$/;

export function validateJsonLd(input: string): { issues: Issue[]; items: { path: string; types: string[] }[] } {
  const issues: Issue[] = [];
  const items: { path: string; types: string[] }[] = [];
  const blocks = extractBlocks(input);
  if (!blocks.length) return { issues: [{ level: "error", path: "", msg: "noInput" }], items };
  blocks.forEach((b, bi) => {
    const root = blocks.length > 1 ? `block ${bi + 1}` : "";
    let data: unknown;
    try {
      data = JSON.parse(b.src);
    } catch (e) {
      issues.push({ level: "error", path: root, msg: `Not valid JSON: ${(e as Error).message}` });
      return;
    }
    const tops = Array.isArray(data) ? data : [data];
    tops.forEach((top, ti) => {
      const p0 = [root, Array.isArray(data) ? `[${ti}]` : ""].filter(Boolean).join(" ");
      if (!isObj(top)) {
        issues.push({ level: "error", path: p0, msg: "The top level must be an object (or an array of objects)." });
        return;
      }
      const pp = p0 || "root";
      const ctx = top["@context"];
      const ctxOk = (c: unknown): boolean => (typeof c === "string" ? /^https?:\/\/schema\.org\/?$/.test(c.trim()) : Array.isArray(c) ? c.some(ctxOk) : isObj(c) && typeof c["@vocab"] === "string" && /schema\.org/.test(c["@vocab"] as string));
      if (ctx === undefined) issues.push({ level: "error", path: pp, msg: 'Missing "@context". Add "@context": "https://schema.org".' });
      else if (!ctxOk(ctx)) issues.push({ level: "warning", path: pp, msg: `"@context" is ${JSON.stringify(ctx)}; search engines expect "https://schema.org".` });
      else if (typeof ctx === "string" && ctx.startsWith("http://")) issues.push({ level: "info", path: pp, msg: '"@context" uses http; "https://schema.org" is preferred (both work).' });
      if (Array.isArray(top["@graph"])) (top["@graph"] as unknown[]).forEach((g, gi) => node(g, `${p0 ? p0 + " " : ""}@graph[${gi}]`, true));
      else node(top, p0 || "root", true);
    });
  });
  function node(v: unknown, path: string, isItem: boolean) {
    if (!isObj(v)) return;
    const types = typesOf(v);
    if (isItem && !types.length && !v["@id"]) issues.push({ level: "error", path, msg: 'Missing "@type". Every item needs a type such as "Article" or "Product".' });
    if (types.length) items.push({ path, types });
    for (const t of types) {
      const r = RULES[t];
      if (!r) {
        if (isItem) issues.push({ level: "info", path, msg: `"${t}" is not one of the types this tool knows; only general checks were run.` });
        continue;
      }
      for (const alts of r.required) if (!alts.some((k) => has(v, k))) issues.push({ level: "error", path, msg: `${t} needs ${alts.map((a) => `"${a}"`).join(" or ")}.` });
      const missing = r.recommended.filter((k) => !has(v, k));
      if (missing.length) issues.push({ level: "warning", path, msg: `${t}: recommended ${missing.map((a) => `"${a}"`).join(", ")} ${missing.length > 1 ? "are" : "is"} missing.` });
    }
    // Type-specific structure checks.
    if (types.includes("FAQPage")) {
      const me = v.mainEntity;
      const list = Array.isArray(me) ? me : me ? [me] : [];
      list.forEach((q, i) => {
        if (isObj(q) && !typesOf(q).includes("Question")) issues.push({ level: "error", path: `${path}.mainEntity[${i}]`, msg: 'Each FAQ entry must have "@type": "Question".' });
      });
    }
    if (types.includes("BreadcrumbList") && Array.isArray(v.itemListElement)) {
      (v.itemListElement as unknown[]).forEach((li, i) => {
        if (!isObj(li)) return;
        const pos = li.position;
        if (pos !== undefined && Number(pos) !== i + 1) issues.push({ level: "warning", path: `${path}.itemListElement[${i}]`, msg: `position is ${JSON.stringify(pos)}; breadcrumbs are usually numbered 1, 2, 3 in order (expected ${i + 1}).` });
        if (!has(li, "item") && i < (v.itemListElement as unknown[]).length - 1) issues.push({ level: "warning", path: `${path}.itemListElement[${i}]`, msg: 'Only the last breadcrumb may leave out "item" (its URL).' });
      });
    }
    if (types.some((t) => t === "Offer")) {
      if (has(v, "price") && !/^\d+(\.\d+)?$/.test(String(v.price))) issues.push({ level: "error", path, msg: `price ${JSON.stringify(v.price)} must be a plain number like 19.99 (no currency symbol or thousands separator).` });
      if (has(v, "priceCurrency") && !/^[A-Z]{3}$/.test(String(v.priceCurrency))) issues.push({ level: "error", path, msg: `priceCurrency ${JSON.stringify(v.priceCurrency)} must be a 3-letter ISO 4217 code like USD.` });
    }
    if (types.includes("AggregateRating") || types.includes("Rating")) {
      const val = Number(v.ratingValue), best = has(v, "bestRating") ? Number(v.bestRating) : 5, worst = has(v, "worstRating") ? Number(v.worstRating) : 1;
      if (has(v, "ratingValue") && (!isFinite(val) || val > best || val < worst)) issues.push({ level: "error", path, msg: `ratingValue ${JSON.stringify(v.ratingValue)} must be a number between ${worst} and ${best}.` });
    }
    for (const [k, val] of Object.entries(v)) {
      if (k.startsWith("@")) continue;
      const vals = Array.isArray(val) ? val : [val];
      for (const x of vals) {
        if (typeof x === "string") {
          if (DATE_PROPS.has(k) && !ISO_DATE.test(x.trim())) issues.push({ level: "error", path: `${path}.${k}`, msg: `"${x}" is not an ISO 8601 date (use 2026-12-05 or 2026-12-05T09:00:00+00:00).` });
          if (URL_PROPS.has(k) && !/^(https?:)?\/\//.test(x.trim()) && !x.startsWith("/")) issues.push({ level: "warning", path: `${path}.${k}`, msg: `"${x}" does not look like a URL; use an absolute https:// address.` });
          if (URL_PROPS.has(k) && x.startsWith("/")) issues.push({ level: "warning", path: `${path}.${k}`, msg: `"${x}" is relative; use an absolute https:// URL.` });
          if (DURATION_PROPS.has(k) && !ISO_DUR.test(x.trim())) issues.push({ level: "error", path: `${path}.${k}`, msg: `"${x}" is not an ISO 8601 duration (for example PT30M or PT1H15M).` });
          if (ENUMS[k]) {
            const short = x.replace(/^https?:\/\/schema\.org\//, "");
            if (!ENUMS[k].includes(short)) issues.push({ level: "error", path: `${path}.${k}`, msg: `"${x}" is not a valid ${k}. Use one of: ${ENUMS[k].slice(0, 6).map((e) => "https://schema.org/" + e).join(", ")}${ENUMS[k].length > 6 ? ", ..." : ""}.` });
            else if (!/^https?:\/\/schema\.org\//.test(x)) issues.push({ level: "info", path: `${path}.${k}`, msg: `Write "${x}" as the full URL "https://schema.org/${short}".` });
          }
          if (/<[a-z][\s\S]*>/i.test(x) && k !== "text" && k !== "description" && k !== "articleBody") issues.push({ level: "info", path: `${path}.${k}`, msg: "Contains HTML markup; most properties expect plain text." });
        } else if (isObj(x)) node(x, `${path}.${k}${Array.isArray(val) ? `[${vals.indexOf(x)}]` : ""}`, false);
      }
      if (typeof val === "string" && !val.trim()) issues.push({ level: "warning", path: `${path}.${k}`, msg: "Empty value." });
    }
  }
  return { issues, items };
}
