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
  "pwned-password-check",
  "dictionary",
  "brand-logos",
  "icon-search",
  "favicon-grabber",
  "ai-model-prices",
  "crypto-prices",
  "wayback-machine",
  "domain-availability-checker",
  "book-lookup",
  "tldr-pages",
  "package-search",
  "notepad-calculator",
];
/** Optional AI with the user's own Gemini key (opt-in; text goes to Google, never to Nifkit). Also web, note "key". */
const KEY = ["speech-to-text", "ai-writer", "paragraph-rewriter", "text-summarizer", "chat-with-pdf", "ask-your-csv", "ai-data-extractor", "image-describer", "screenshot-to-html", "ai-meeting-notes", "ai-subject-line-generator", "ai-headline-generator", "ai-blog-outline-generator", "ai-meta-description-generator", "ai-regex-generator", "ai-sql-generator", "ai-formula-generator", "ai-cron-generator"];
/** Bring-your-own-key tools (key vault, src/lib/key-vault.ts): requests go straight to the provider the user picks. Web note "byok". */
const BYOK: string[] = ["ai-chat", "gif-search", "stock-photo-search", "link-shortener", "discord-webhook-sender", "stock-quotes", "webpage-to-markdown", "ai-web-search"];
/** Local tools with an optional engine on the user's own key (key vault). Web note "byokopt". */
const BYOK_OPT: string[] = ["text-to-speech", "ai-image-generator"];
/** Every tool that can use a key from the key vault: their pages get the strict security policy (scripts/gen-csp.mjs) and no analytics. */
export const KEY_TOOLS: readonly string[] = [...KEY, ...BYOK, ...BYOK_OPT];
const OVERRIDES: Record<string, { runtime?: Runtime; pricing?: Pricing }> = {
  ...Object.fromEntries([...WEB, ...KEY, ...BYOK, ...BYOK_OPT].map((slug) => [slug, { runtime: "web" as Runtime }])),
  // "example-cloud-tool": { runtime: "cloud", pricing: "paid" },
};

export const runtimeOf = (slug: string): Runtime => OVERRIDES[slug]?.runtime ?? "local";

/**
 * What a "web" tool actually sends, so the "Not fully local" banner and FAQ answer say it accurately
 * (strings ui.webNote / ui.webNote_<kind>, ui.faqWebA / ui.faqWebA_<kind>):
 *   input  what the user enters (a domain, URL, request). The default; covers every unlisted web tool.
 *   test   synthetic test traffic only (random bytes), never the user's data
 *   rates  fetches live rates; only the currency code is named, typed amounts stay on the device
 *   probe  contacts STUN / IP lookup services to see the user's own IP; nothing typed is sent
 *   key    optional AI: only when the user adds their own Gemini key, what they send goes to Google with it
 *   hash   sends only a 5-character SHA-1 hash prefix (k-anonymity), never what was typed
 *   query  sends only the word, name or code the user looks up to the public service named on the page
 *   catalog downloads a public list (prices, a catalogue, an index); what the user types to filter it stays local
 *   byok   the request goes straight to the service the user picks, with their own key (key vault)
 *   byokopt works on the device; only an optional engine on the user's own key sends the input to that service
 * Only list a tool here after checking every request it makes; when unsure, leave it on "input".
 */
export type WebNote = "input" | "test" | "rates" | "probe" | "hash" | "key" | "query" | "catalog" | "byok" | "byokopt";
const WEB_NOTE: Record<string, Exclude<WebNote, "input">> = {
  "internet-speed-test": "test",
  "webrtc-leak-test": "probe",
  "currency-converter": "rates",
  "satoshi-converter": "rates",
  "notepad-calculator": "rates",
  "pwned-password-check": "hash",
  "dictionary": "query",
  "brand-logos": "catalog",
  "icon-search": "query",
  "favicon-grabber": "query",
  "ai-model-prices": "catalog",
  "crypto-prices": "catalog",
  "wayback-machine": "query",
  "domain-availability-checker": "query",
  "book-lookup": "query",
  ...Object.fromEntries(KEY.map((slug) => [slug, "key" as const])),
  ...Object.fromEntries(BYOK.map((slug) => [slug, "byok" as const])),
  ...Object.fromEntries(BYOK_OPT.map((slug) => [slug, "byokopt" as const])),
};
export const webNoteOf = (slug: string): WebNote => WEB_NOTE[slug] ?? "input";
export const pricingOf = (slug: string): Pricing => OVERRIDES[slug]?.pricing ?? "free";
/** Attribute tag ids for a tool, in display order. */
export const attrTagsOf = (slug: string): string[] => [pricingOf(slug), runtimeOf(slug)];
export const ATTR_TAGS = ["free", "paid", "local", "web", "cloud"] as const;
export const isAttrTag = (id: string) => (ATTR_TAGS as readonly string[]).includes(id);

/** Tools that need a connection for part of their work (they still open offline, with a notice). */
export const needsNetwork = (slug: string) => runtimeOf(slug) !== "local";
