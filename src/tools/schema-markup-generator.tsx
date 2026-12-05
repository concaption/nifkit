"use client";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Select } from "@/components/ui/Select";
import { DatePicker, DateTimePicker } from "@/components/ui/DatePicker";
import { Plus, Trash2 } from "@/components/icons";
import { Check, Controls, Panel, type ToolProps } from "./kit";
import { CodeTabs } from "./_design/w2";
import { validateJsonLd } from "./_web-dev-3/schema";

type Kind = "Article" | "Product" | "FAQPage" | "BreadcrumbList" | "LocalBusiness" | "Event" | "Organization";
const KINDS: Kind[] = ["Article", "Product", "FAQPage", "BreadcrumbList", "LocalBusiness", "Event", "Organization"];
type F = Record<string, string>;
type Pair = { a: string; b: string };

const INIT: Record<Kind, F> = {
  Article: { subtype: "Article", headline: "How to brew pour-over coffee at home", description: "A step-by-step guide to a clean, sweet cup.", image: "https://example.com/images/pour-over.jpg", authorName: "Sam Rivera", authorUrl: "https://example.com/authors/sam", publisherName: "Example Coffee", publisherLogo: "https://example.com/logo.png", datePublished: "2026-12-01", dateModified: "2026-12-05", url: "https://example.com/blog/pour-over" },
  Product: { name: "Ceramic Pour-Over Dripper", description: "Hand-glazed ceramic dripper for one to two cups.", image: "https://example.com/images/dripper.jpg", sku: "DRIP-01", brand: "Example Coffee", price: "29.00", currency: "USD", availability: "InStock", condition: "NewCondition", url: "https://example.com/shop/dripper", ratingValue: "4.7", reviewCount: "128" },
  FAQPage: {},
  BreadcrumbList: {},
  LocalBusiness: { subtype: "CafeOrCoffeeShop", name: "Example Coffee Bar", image: "https://example.com/images/shop.jpg", url: "https://example.com", telephone: "+1-555-0100", priceRange: "$$", street: "12 Market Street", city: "Springfield", region: "IL", postal: "62701", country: "US", lat: "39.7817", lng: "-89.6501", hours: "Mo-Fr 07:00-18:00\nSa-Su 08:00-16:00" },
  Event: { name: "Home Barista Workshop", description: "Two hours of hands-on brewing.", start: "2027-01-15T18:00", end: "2027-01-15T20:00", mode: "OfflineEventAttendanceMode", status: "EventScheduled", venue: "Example Coffee Bar", address: "12 Market Street, Springfield, IL 62701", onlineUrl: "", image: "https://example.com/images/workshop.jpg", organizer: "Example Coffee", organizerUrl: "https://example.com", price: "35", currency: "USD", ticketUrl: "https://example.com/tickets" },
  Organization: { subtype: "Organization", name: "Example Coffee", url: "https://example.com", logo: "https://example.com/logo.png", description: "Small-batch coffee roasters.", email: "hello@example.com", telephone: "+1-555-0100", contactType: "customer service", sameAs: "https://www.instagram.com/example\nhttps://www.linkedin.com/company/example" },
};

const lines = (s: string | undefined) => (s ?? "").split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
const one = (s: string | undefined) => (s ?? "").trim() || undefined;
/** Drop empty values so the JSON stays clean. */
function prune(v: unknown): unknown {
  if (Array.isArray(v)) {
    const a = v.map(prune).filter((x) => x !== undefined);
    return a.length ? a : undefined;
  }
  if (v && typeof v === "object") {
    const o: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(v)) {
      const p = prune(x);
      if (p !== undefined) o[k] = p;
    }
    const keys = Object.keys(o).filter((k) => k !== "@type");
    return keys.length ? o : undefined;
  }
  return v === "" || v === undefined || v === null ? undefined : v;
}
const isoTz = (s: string | undefined) => (s && s.length === 16 ? s + ":00" : s);
const img = (s: string | undefined) => {
  const l = lines(s);
  return l.length > 1 ? l : l[0];
};

function build(kind: Kind, f: F, pairs: Pair[]): Record<string, unknown> {
  const S = "https://schema.org/";
  switch (kind) {
    case "Article":
      return { "@type": f.subtype || "Article", headline: one(f.headline), description: one(f.description), image: img(f.image), author: { "@type": "Person", name: one(f.authorName), url: one(f.authorUrl) }, publisher: { "@type": "Organization", name: one(f.publisherName), logo: one(f.publisherLogo) ? { "@type": "ImageObject", url: one(f.publisherLogo) } : undefined }, datePublished: one(f.datePublished), dateModified: one(f.dateModified), mainEntityOfPage: one(f.url) ? { "@type": "WebPage", "@id": one(f.url) } : undefined };
    case "Product":
      return {
        "@type": "Product",
        name: one(f.name),
        description: one(f.description),
        image: img(f.image),
        sku: one(f.sku),
        brand: one(f.brand) ? { "@type": "Brand", name: one(f.brand) } : undefined,
        offers: { "@type": "Offer", price: one(f.price), priceCurrency: one(f.currency)?.toUpperCase(), availability: f.availability ? S + f.availability : undefined, itemCondition: f.condition ? S + f.condition : undefined, url: one(f.url) },
        aggregateRating: one(f.ratingValue) ? { "@type": "AggregateRating", ratingValue: one(f.ratingValue), reviewCount: one(f.reviewCount) } : undefined,
      };
    case "FAQPage":
      return { "@type": "FAQPage", mainEntity: pairs.filter((p) => p.a.trim()).map((p) => ({ "@type": "Question", name: p.a.trim(), acceptedAnswer: { "@type": "Answer", text: p.b.trim() } })) };
    case "BreadcrumbList":
      return { "@type": "BreadcrumbList", itemListElement: pairs.filter((p) => p.a.trim()).map((p, i) => ({ "@type": "ListItem", position: i + 1, name: p.a.trim(), item: one(p.b) })) };
    case "LocalBusiness":
      return {
        "@type": f.subtype || "LocalBusiness",
        name: one(f.name),
        image: img(f.image),
        url: one(f.url),
        telephone: one(f.telephone),
        priceRange: one(f.priceRange),
        address: { "@type": "PostalAddress", streetAddress: one(f.street), addressLocality: one(f.city), addressRegion: one(f.region), postalCode: one(f.postal), addressCountry: one(f.country) },
        geo: one(f.lat) && one(f.lng) ? { "@type": "GeoCoordinates", latitude: Number(f.lat), longitude: Number(f.lng) } : undefined,
        openingHours: lines(f.hours),
      };
    case "Event": {
      const online = f.mode === "OnlineEventAttendanceMode";
      const place = { "@type": "Place", name: one(f.venue), address: one(f.address) };
      const virt = { "@type": "VirtualLocation", url: one(f.onlineUrl) };
      return {
        "@type": "Event",
        name: one(f.name),
        description: one(f.description),
        startDate: isoTz(one(f.start)),
        endDate: isoTz(one(f.end)),
        eventAttendanceMode: S + f.mode,
        eventStatus: S + f.status,
        location: online ? virt : f.mode === "MixedEventAttendanceMode" ? [place, virt] : place,
        image: img(f.image),
        organizer: { "@type": "Organization", name: one(f.organizer), url: one(f.organizerUrl) },
        offers: one(f.price) ? { "@type": "Offer", price: one(f.price), priceCurrency: one(f.currency)?.toUpperCase(), url: one(f.ticketUrl), availability: S + "InStock" } : undefined,
      };
    }
    case "Organization":
      return { "@type": f.subtype || "Organization", name: one(f.name), url: one(f.url), logo: one(f.logo), description: one(f.description), email: one(f.email), telephone: one(f.telephone), sameAs: lines(f.sameAs), contactPoint: one(f.telephone) || one(f.email) ? { "@type": "ContactPoint", telephone: one(f.telephone), email: one(f.email), contactType: one(f.contactType) } : undefined };
  }
}

type Field = { k: string; type?: "text" | "area" | "date" | "datetime" | "select"; opts?: string[]; half?: boolean };
const FIELDS: Record<Kind, Field[]> = {
  Article: [{ k: "subtype", type: "select", opts: ["Article", "NewsArticle", "BlogPosting"], half: true }, { k: "headline" }, { k: "description", type: "area" }, { k: "image", type: "area" }, { k: "authorName", half: true }, { k: "authorUrl", half: true }, { k: "publisherName", half: true }, { k: "publisherLogo", half: true }, { k: "datePublished", type: "date", half: true }, { k: "dateModified", type: "date", half: true }, { k: "url" }],
  Product: [{ k: "name" }, { k: "description", type: "area" }, { k: "image", type: "area" }, { k: "sku", half: true }, { k: "brand", half: true }, { k: "price", half: true }, { k: "currency", half: true }, { k: "availability", type: "select", opts: ["InStock", "OutOfStock", "PreOrder", "BackOrder", "LimitedAvailability", "Discontinued"], half: true }, { k: "condition", type: "select", opts: ["NewCondition", "UsedCondition", "RefurbishedCondition", "DamagedCondition"], half: true }, { k: "url" }, { k: "ratingValue", half: true }, { k: "reviewCount", half: true }],
  FAQPage: [],
  BreadcrumbList: [],
  LocalBusiness: [{ k: "subtype", type: "select", opts: ["LocalBusiness", "CafeOrCoffeeShop", "Restaurant", "Store", "Dentist", "MedicalClinic", "LegalService", "AutoRepair", "BeautySalon", "HealthClub", "RealEstateAgent", "Hotel"], half: true }, { k: "name", half: true }, { k: "url", half: true }, { k: "telephone", half: true }, { k: "image" }, { k: "street" }, { k: "city", half: true }, { k: "region", half: true }, { k: "postal", half: true }, { k: "country", half: true }, { k: "lat", half: true }, { k: "lng", half: true }, { k: "priceRange", half: true }, { k: "hours", type: "area" }],
  Event: [{ k: "name" }, { k: "description", type: "area" }, { k: "start", type: "datetime", half: true }, { k: "end", type: "datetime", half: true }, { k: "mode", type: "select", opts: ["OfflineEventAttendanceMode", "OnlineEventAttendanceMode", "MixedEventAttendanceMode"], half: true }, { k: "status", type: "select", opts: ["EventScheduled", "EventPostponed", "EventRescheduled", "EventMovedOnline", "EventCancelled"], half: true }, { k: "venue", half: true }, { k: "address", half: true }, { k: "onlineUrl" }, { k: "image" }, { k: "organizer", half: true }, { k: "organizerUrl", half: true }, { k: "price", half: true }, { k: "currency", half: true }, { k: "ticketUrl" }],
  Organization: [{ k: "subtype", type: "select", opts: ["Organization", "Corporation", "NGO", "EducationalOrganization", "OnlineStore", "NewsMediaOrganization"], half: true }, { k: "name", half: true }, { k: "url", half: true }, { k: "logo", half: true }, { k: "description", type: "area" }, { k: "email", half: true }, { k: "telephone", half: true }, { k: "contactType" }, { k: "sameAs", type: "area" }],
};

const FAQ: Pair[] = [
  { a: "Do you ship internationally?", b: "Yes, we ship to over 40 countries. Delivery takes 5 to 10 business days." },
  { a: "Can I return an item?", b: "You can return unused items within 30 days for a full refund." },
];
const CRUMBS: Pair[] = [
  { a: "Home", b: "https://example.com/" },
  { a: "Shop", b: "https://example.com/shop" },
  { a: "Dripper", b: "https://example.com/shop/dripper" },
];

export default function SchemaMarkupGenerator({ t, c }: ToolProps) {
  const [kind, setKind] = useState<Kind>("Article");
  const [data, setData] = useState<Record<Kind, F>>(INIT);
  const [faq, setFaq] = useState<Pair[]>(FAQ);
  const [crumbs, setCrumbs] = useState<Pair[]>(CRUMBS);
  const [wrap, setWrap] = useState(true);
  const f = data[kind];
  const set = (k: string, v: string) => setData((d) => ({ ...d, [kind]: { ...d[kind], [k]: v } }));
  const pairs = kind === "FAQPage" ? faq : crumbs;
  const setPairs = kind === "FAQPage" ? setFaq : setCrumbs;
  const json = useMemo(() => JSON.stringify({ "@context": "https://schema.org", ...(prune(build(kind, f, pairs)) as object) }, null, 2), [kind, f, pairs]);
  const code = wrap ? `<script type="application/ld+json">\n${json}\n</script>` : json;
  const check = useMemo(() => validateJsonLd(json).issues.filter((i) => i.level === "error"), [json]);
  return (
    <div className="space-y-4">
      <Controls>
        <Select label={t.type} value={kind} onChange={(v) => setKind(v as Kind)} options={KINDS.map((k) => ({ value: k, label: t[k] ?? k }))} containerClassName="w-60" />
        <Check label={t.wrap} v={wrap} set={setWrap} />
      </Controls>
      <div className="grid gap-4 xl:grid-cols-2">
        <Panel className="min-w-0 space-y-3">
          {(kind === "FAQPage" || kind === "BreadcrumbList") && (
            <div className="space-y-3">
              {pairs.map((p, i) => (
                <div key={i} className="grid gap-2 rounded-xl border border-border p-3 sm:grid-cols-[1fr_auto]">
                  <div className="min-w-0 space-y-2">
                    <input className="field" dir="auto" aria-label={kind === "FAQPage" ? t.question : t.crumbName} placeholder={kind === "FAQPage" ? t.question : t.crumbName} value={p.a} onChange={(e) => setPairs(pairs.map((x, j) => (j === i ? { ...x, a: e.target.value } : x)))} />
                    {kind === "FAQPage" ? (
                      <textarea className="field min-h-16" dir="auto" aria-label={t.answer} placeholder={t.answer} value={p.b} onChange={(e) => setPairs(pairs.map((x, j) => (j === i ? { ...x, b: e.target.value } : x)))} />
                    ) : (
                      <input className="field font-mono" dir="ltr" aria-label={t.crumbUrl} placeholder="https://" value={p.b} onChange={(e) => setPairs(pairs.map((x, j) => (j === i ? { ...x, b: e.target.value } : x)))} />
                    )}
                  </div>
                  <IconButton label={c.remove} variant="ghost" size="sm" disabled={pairs.length <= 1} onClick={() => setPairs(pairs.filter((_, j) => j !== i))}>
                    <Trash2 className="h-4 w-4" />
                  </IconButton>
                </div>
              ))}
              <Button type="button" variant="secondary" size="sm" onClick={() => setPairs([...pairs, { a: "", b: "" }])}>
                <Plus className="h-4 w-4" /> {kind === "FAQPage" ? t.addQuestion : t.addCrumb}
              </Button>
            </div>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            {FIELDS[kind].map((fd) => {
              const id = `sm-${kind}-${fd.k}`;
              const label = t[`f_${fd.k}`] ?? fd.k;
              const cls = fd.half ? "min-w-0" : "min-w-0 sm:col-span-2";
              if (fd.type === "select")
                return (
                  <div key={fd.k} className={cls}>
                    <Select label={label} value={f[fd.k] ?? ""} onChange={(v) => set(fd.k, v)} options={fd.opts!.map((o) => ({ value: o, label: o.replace(/([a-z])([A-Z])/g, "$1 $2") }))} />
                  </div>
                );
              if (fd.type === "date")
                return (
                  <div key={fd.k} className={cls}>
                    <DatePicker label={label} value={f[fd.k] ?? ""} onChange={(v) => set(fd.k, v)} clearable />
                  </div>
                );
              if (fd.type === "datetime")
                return (
                  <div key={fd.k} className={cls}>
                    <DateTimePicker label={label} value={f[fd.k] ?? ""} onChange={(v) => set(fd.k, v)} clearable />
                  </div>
                );
              return (
                <div key={fd.k} className={cls}>
                  <label className="label" htmlFor={id}>
                    {label}
                  </label>
                  {fd.type === "area" ? (
                    <textarea id={id} className="field min-h-16" dir="auto" value={f[fd.k] ?? ""} onChange={(e) => set(fd.k, e.target.value)} />
                  ) : (
                    <input id={id} className="field" dir="auto" value={f[fd.k] ?? ""} onChange={(e) => set(fd.k, e.target.value)} />
                  )}
                  {t[`h_${fd.k}`] && <p className="mt-1 text-xs text-text-tertiary">{t[`h_${fd.k}`]}</p>}
                </div>
              );
            })}
          </div>
        </Panel>
        <div className="min-w-0 space-y-3 xl:sticky xl:top-4 xl:self-start">
          <CodeTabs c={c} maxH="max-h-[70vh]" label="JSON-LD" tabs={[{ id: "code", label: "JSON-LD", code, filename: wrap ? "schema.html" : "schema.jsonld" }]} />
          {check.length ? (
            <ul className="space-y-1 text-sm text-semantic-warning">
              {check.map((x, i) => (
                <li key={i}>{x.msg}</li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-semantic-success">{t.valid}</p>
          )}
          <p className="text-xs text-text-tertiary">{t.hint}</p>
        </div>
      </div>
    </div>
  );
}
