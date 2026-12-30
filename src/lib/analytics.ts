// Usage analytics: Google Tag Manager + Mixpanel.
// Rules: events carry only page, tool slug/category, locale and UI choices. Never file names, file contents,
// text typed into tools or search queries. Off when the visitor opts out in Settings, or the browser sends
// Global Privacy Control or Do Not Track. Loaded after the page is idle so it never competes with the tools.
// Analytics IDs come from the build environment (NEXT_PUBLIC_GTM_ID, NEXT_PUBLIC_MIXPANEL_TOKEN; see .env.example).
// Unset = no analytics at all, so a fork or a local build never reports into the official nifkit.com projects.
// Never on key pages (lib/key-pages.ts: the bring-your-own-key tools and Settings): their security policy only allows
// the key providers, so GTM and Mixpanel are not loaded there and no events are sent from them.
import { isKeyPage } from "./key-pages";

export const GTM_ID = process.env.NEXT_PUBLIC_GTM_ID || "";
export const MIXPANEL_TOKEN = process.env.NEXT_PUBLIC_MIXPANEL_TOKEN || "";
export const ANALYTICS_KEY = "nifkit:analytics"; // "off" = opted out

type Props = Record<string, string | number | boolean | undefined>;
type Mixpanel = { track: (e: string, p?: Props) => void; opt_out_tracking: () => void; register: (p: Props) => void };

let mp: Mixpanel | null = null;
let queue: [string, Props?][] = [];
let started = false;

declare global {
  interface Window {
    dataLayer?: unknown[];
  }
}

export function analyticsAllowed(): boolean {
  if (typeof window === "undefined") return false;
  try {
    if (localStorage.getItem(ANALYTICS_KEY) === "off") return false;
  } catch {}
  const n = navigator as Navigator & { globalPrivacyControl?: boolean };
  if (n.globalPrivacyControl || n.doNotTrack === "1") return false;
  if (isKeyPage(location.pathname)) return false;
  // A private Secret Santa link carries a name after the #, and analytics tools record whole addresses.
  if (location.hash.startsWith("#draw=")) return false;
  return location.hostname === "nifkit.com" || location.hostname.endsWith(".nifkit.com");
}

/** Send an event to both tools. Safe to call before they load (queued) or when analytics is off (dropped). */
export function track(event: string, props?: Props) {
  if (!analyticsAllowed()) return;
  window.dataLayer = window.dataLayer || [];
  window.dataLayer.push({ event: event.toLowerCase().replace(/\s+/g, "_"), ...props });
  if (mp) mp.track(event, props);
  else if (queue.length < 50) queue.push([event, props]);
}

/** The tool slug of the current page, or undefined. Lets shared buttons tag events without props. */
export function currentTool(): string | undefined {
  const seg = location.pathname.split("/")[2];
  return seg && !["c", "t", "settings", "privacy", "contact", "sponsor", "start", "bookmarks", "offline", "sitemap"].includes(seg) ? seg : undefined;
}

export function startAnalytics(locale: string) {
  if (started || !analyticsAllowed() || (!GTM_ID && !MIXPANEL_TOKEN)) return;
  started = true;
  // GTM, standard bootstrap. Ads storage stays denied: Nifkit shows no ads.
  const w = window as Window & { gtag?: (...a: unknown[]) => void };
  w.dataLayer = w.dataLayer || [];
  w.gtag = function gtag() {
    // eslint-disable-next-line prefer-rest-params
    w.dataLayer!.push(arguments);
  };
  w.gtag("consent", "default", { ad_storage: "denied", ad_user_data: "denied", ad_personalization: "denied", analytics_storage: "granted" });
  w.dataLayer.push({ "gtm.start": Date.now(), event: "gtm.js", site_locale: locale });
  if (GTM_ID) {
    const s = document.createElement("script");
    s.async = true;
    s.src = `https://www.googletagmanager.com/gtm.js?id=${GTM_ID}`;
    document.head.appendChild(s);
  }

  if (!MIXPANEL_TOKEN) return;
  // The core build: same API, without the session recorder and other add-ons we do not use (record_sessions_percent is 0).
  import("mixpanel-browser/dist/mixpanel-core.cjs.js").then(({ default: mixpanel }) => {
    mixpanel.init(MIXPANEL_TOKEN, {
      track_pageview: "url-with-path",
      persistence: "localStorage",
      autocapture: false,
      record_sessions_percent: 0,
      // Full URLs can carry tool state (a countdown title in the hash, a saved-file id in the query): send only
      // the path (current_url_path) and the referring domain.
      property_blacklist: ["$current_url", "$referrer", "$initial_referrer", "current_url_search", "current_url_hash"],
    });
    mixpanel.register({ locale, standalone: matchMedia("(display-mode: standalone)").matches });
    mp = mixpanel as unknown as Mixpanel;
    for (const [e, p] of queue) mp.track(e, p);
    queue = [];
  });
}

/** Settings toggle. Turning it off also tells Mixpanel to stop on this device. */
export function setAnalytics(on: boolean) {
  try {
    if (on) localStorage.removeItem(ANALYTICS_KEY);
    else localStorage.setItem(ANALYTICS_KEY, "off");
  } catch {}
  if (!on) {
    mp?.opt_out_tracking();
    if (window.dataLayer) window.dataLayer.push({ event: "analytics_opt_out" });
    (window as Window & { gtag?: (...a: unknown[]) => void }).gtag?.("consent", "update", { analytics_storage: "denied" });
  }
}
