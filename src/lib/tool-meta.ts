// Where a tool runs and what it costs. Most tools run fully in the browser and are free.
//   local  everything stays on the device
//   web    runs in the browser but contacts an outside service with what the user enters
//          (a DNS-over-HTTPS resolver, RDAP, the URL or endpoint the user typed); must be labelled
//   cloud  runs on our servers (none today)
// A tool only needs an entry here and every badge, tag, filter, privacy note and FAQ answer follows.
export type Runtime = "local" | "web" | "cloud";
export type Pricing = "free" | "paid";

/** Tools that send what the user enters to an outside service, from the browser. */
const WEB = [
  "ip-lookup",
  "hosting-checker",
  "gravatar-checker",
  "latex-editor",
  "doi-to-bibtex",
  "latex-to-word",
  "word-to-latex",
  "http-client",
  "api-client",
  "font-pairing",
  "dns-lookup",
  "mx-lookup",
  "spf-checker",
  "dkim-checker",
  "dmarc-checker",
  "whois-lookup",
  "websocket-tester",
  "sse-tester",
  "graphql-playground",
  "responsive-screen-tester",
  "email-deliverability-checker",
  "blacklist-checker",
  "tracking-domain-checker",
  "domain-age-checker",
  "cold-email-domain-generator",
  "email-provider-lookup",
  "currency-converter",
  "youtube-thumbnail-grabber",
  "satoshi-converter",
  "weather-forecast",
  "world-radio",
  "internet-speed-test",
  "webrtc-leak-test",
  "quran-recitation",
];
const OVERRIDES: Record<string, { runtime?: Runtime; pricing?: Pricing }> = {
  ...Object.fromEntries(WEB.map((slug) => [slug, { runtime: "web" as Runtime }])),
  // "example-cloud-tool": { runtime: "cloud", pricing: "paid" },
};

export const runtimeOf = (slug: string): Runtime => OVERRIDES[slug]?.runtime ?? "local";
export const pricingOf = (slug: string): Pricing => OVERRIDES[slug]?.pricing ?? "free";
/** Attribute tag ids for a tool, in display order. */
export const attrTagsOf = (slug: string): string[] => [pricingOf(slug), runtimeOf(slug)];
export const ATTR_TAGS = ["free", "paid", "local", "web", "cloud"] as const;
export const isAttrTag = (id: string) => (ATTR_TAGS as readonly string[]).includes(id);

/** Tools that need a connection for part of their work (they still open offline, with a notice). */
export const needsNetwork = (slug: string) => runtimeOf(slug) !== "local";
