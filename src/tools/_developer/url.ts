// URL helpers for url-encoder, url-decoder and url-cleaner.

/** Decode percent-escapes leniently: valid UTF-8 runs are decoded, broken ones are left as typed. */
export function lenientDecode(s: string, plusAsSpace: boolean): { text: string; broken: number } {
  let broken = 0;
  const src = plusAsSpace ? s.replace(/\+/g, " ") : s;
  const text = src.replace(/(?:%[0-9a-fA-F]{2})+/g, (run) => {
    try {
      return decodeURIComponent(run);
    } catch {
      // decode byte by byte, keeping invalid sequences
      const bytes = run.match(/%../g)!.map((x) => parseInt(x.slice(1), 16));
      let out = "";
      let i = 0;
      while (i < bytes.length) {
        let done = false;
        for (let len = 4; len >= 1 && !done; len--) {
          if (i + len > bytes.length) continue;
          try {
            out += new TextDecoder("utf-8", { fatal: true }).decode(Uint8Array.from(bytes.slice(i, i + len)));
            i += len;
            done = true;
          } catch {
            /* try shorter */
          }
        }
        if (!done) {
          out += "%" + bytes[i].toString(16).toUpperCase().padStart(2, "0");
          broken++;
          i++;
        }
      }
      return out;
    }
  });
  const stray = (src.match(/%(?![0-9a-fA-F]{2})/g) ?? []).length;
  return { text, broken: broken + stray };
}

/** RFC 3986 strict: encodeURIComponent plus ! ' ( ) *. */
export function encodeStrict(s: string) {
  return encodeURIComponent(s).replace(/[!'()*]/g, (ch) => "%" + ch.charCodeAt(0).toString(16).toUpperCase());
}

export function tryUrl(s: string): URL | null {
  const x = s.trim();
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(x)) return null;
  try {
    return new URL(x);
  } catch {
    return null;
  }
}

/** Query string to [key, value] pairs (accepts a full URL, "?a=1" or "a=1&b=2"). */
export function queryPairs(s: string): [string, string][] {
  const x = s.trim();
  let q = x;
  const u = tryUrl(x);
  if (u) q = u.search;
  else if (x.includes("?")) q = x.slice(x.indexOf("?"));
  q = q.replace(/^\?/, "").replace(/#.*$/, "");
  if (!q || !q.includes("=")) return [];
  return [...new URLSearchParams(q)];
}

/* ---------- tracking parameters ---------- */
export const TRACKING_EXACT = [
  "fbclid", "gclid", "gclsrc", "dclid", "gbraid", "wbraid", "msclkid", "twclid", "ttclid", "li_fat_id", "yclid", "igshid", "igsh",
  "mc_cid", "mc_eid", "_hsenc", "_hsmi", "__hssc", "__hstc", "__hsfp", "hsctatracking", "mkt_tok", "oly_anon_id", "oly_enc_id",
  "vero_id", "vero_conv", "_openstat", "_ga", "_gl", "_branch_match_id", "_branch_referrer", "srsltid", "epik", "rb_clickid", "s_cid",
  "wt.mc_id", "wt_mc", "cmpid", "irclickid", "irgwc", "ref_src", "ref_url", "spm", "scm", "trk", "trkcampaign", "sc_campaign",
  "sc_channel", "sc_content", "sc_medium", "sc_outcome", "sc_geo", "sc_country", "ncid", "guccounter", "guce_referrer", "guce_referrer_sig",
  "at_medium", "at_campaign", "at_custom1", "at_custom2", "at_custom3", "at_custom4", "obox_id", "zanpid", "affiliate_id", "aff_platform",
  "aff_trace_key", "algo_pvid", "algo_expid", "btsid", "ws_ab_test", "sr_share", "fb_action_ids", "fb_action_types", "fb_ref", "fb_source",
  "action_object_map", "action_type_map", "action_ref_map", "mibextid", "rdt", "share_id",
];
export const TRACKING_PREFIX = ["utm_", "pk_", "piwik_", "mtm_", "matomo_", "hmb_", "ga_", "pd_rd_", "pf_rd_", "__s", "_bta_"];
/** Extra params removed only on some hosts (these names mean something real elsewhere). */
export const TRACKING_BY_HOST: [RegExp, string[]][] = [
  [/(^|\.)amazon\./, ["ref", "ref_", "psc", "qid", "sr", "crid", "sprefix", "content-id", "dib", "dib_tag", "th", "linkcode", "tag", "linkid", "camp", "creative", "creativeasin", "ascsubtag"]],
  [/(^|\.)(youtube\.com|youtu\.be)$/, ["feature", "pp", "ab_channel", "si"]],
  [/(^|\.)(twitter\.com|x\.com)$/, ["s", "t"]],
  [/(^|\.)(linkedin\.com)$/, ["trackingid", "refid", "lipi", "midtoken", "midsig", "trk", "trkemail", "eid", "originalsubdomain"]],
  [/(^|\.)(instagram\.com)$/, ["img_index"]],
  [/(^|\.)spotify\.com$/, ["si", "context", "nd", "dlsi"]],
  [/(^|\.)(tiktok\.com)$/, ["is_from_webapp", "sender_device", "web_id", "_r", "_t", "is_copy_url"]],
  [/(^|\.)(aliexpress\.)/, ["spm", "scm", "pdp_npi", "pdp_ext_f", "gatewayadapt", "_randl_shipto"]],
];
/** Redirect wrappers we can unwrap: host pattern + parameter that carries the real URL. */
const REDIRECTS: [RegExp, RegExp, string][] = [
  [/(^|\.)google\.[a-z.]+$/, /^\/url$/, "q"],
  [/(^|\.)google\.[a-z.]+$/, /^\/url$/, "url"],
  [/^l\.facebook\.com$|^lm\.facebook\.com$/, /^\/l\.php$/, "u"],
  [/^l\.instagram\.com$/, /^\/$/, "u"],
  [/^out\.reddit\.com$/, /.*/, "url"],
  [/^(www\.)?youtube\.com$/, /^\/redirect$/, "q"],
  [/^slack-redir\.net$/, /^\/link$/, "url"],
  [/^(www\.)?linkedin\.com$/, /^\/safety\/go$/, "url"],
  [/^steamcommunity\.com$/, /^\/linkfilter\/?$/, "url"],
];

export type CleanOpts = { unwrap: boolean; stripAll: boolean; stripHash: boolean; extra: string[]; keep: string[] };

export function isTracking(name: string, host: string, extra: string[]) {
  const k = name.toLowerCase();
  if (extra.includes(k)) return true;
  if (TRACKING_EXACT.includes(k)) return true;
  if (TRACKING_PREFIX.some((p) => k.startsWith(p))) return true;
  return TRACKING_BY_HOST.some(([re, list]) => re.test(host) && (list.includes(k) || list.some((p) => p.endsWith("_") && k.startsWith(p))));
}

export function cleanUrl(raw: string, o: CleanOpts): { url: string; removed: string[]; unwrapped: boolean } | null {
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    return null;
  }
  let unwrapped = false;
  if (o.unwrap) {
    for (let i = 0; i < 3; i++) {
      const r = REDIRECTS.find(([h, p, q]) => h.test(u.hostname) && p.test(u.pathname) && u.searchParams.get(q));
      if (!r) break;
      try {
        u = new URL(u.searchParams.get(r[2])!);
        unwrapped = true;
      } catch {
        break;
      }
    }
  }
  const removed: string[] = [];
  const host = u.hostname.toLowerCase();
  const keep = o.keep.map((x) => x.toLowerCase());
  for (const k of [...new Set([...u.searchParams.keys()])]) {
    if (keep.includes(k.toLowerCase())) continue;
    if (o.stripAll || isTracking(k, host, o.extra)) {
      u.searchParams.delete(k);
      removed.push(k);
    }
  }
  // Amazon puts tracking in the path: /dp/B000/ref=sr_1_1
  if (/(^|\.)amazon\./.test(host) && /\/ref=[^/]*$/.test(u.pathname)) {
    u.pathname = u.pathname.replace(/\/ref=[^/]*$/, "");
    removed.push("/ref=");
  }
  if (o.stripHash && u.hash) {
    removed.push("#" + u.hash.slice(1, 20));
    u.hash = "";
  } else if (/^#(:~:text=|xtor=)/.test(u.hash)) {
    removed.push(u.hash.slice(0, 12));
    u.hash = "";
  }
  return { url: u.toString(), removed, unwrapped };
}
