// MX lookups over DNS-over-HTTPS from the browser (Cloudflare first, Google as fallback) and provider detection.
// Only domain names are sent; never full addresses.

export type MxResult = { domain: string; provider: string; mx: string[]; status: "ok" | "nomx" | "nxdomain" | "error"; via?: string };

const RULES: [RegExp, string][] = [
  [/(^|\.)(aspmx\.l\.google\.com|googlemail\.com|google\.com|smtp\.google\.com)$/, "Google Workspace"],
  [/(^|\.)(mail\.protection\.outlook\.com|outlook\.com|hotmail\.com|olc\.protection\.outlook\.com|mail\.eo\.outlook\.com)$/, "Microsoft 365"],
  [/(^|\.)zoho(mail)?\.(com|eu|in|com\.au|jp|com\.cn|sa)$/, "Zoho Mail"],
  [/(^|\.)(pphosted\.com|ppe-hosted\.com|proofpoint\.com)$/, "Proofpoint"],
  [/(^|\.)mimecast(-offshore)?\.(com|co\.za)$/, "Mimecast"],
  [/(^|\.)(iphmx\.com)$/, "Cisco Secure Email"],
  [/(^|\.)(barracudanetworks\.com|ess\.barracudanetworks\.com)$/, "Barracuda"],
  [/(^|\.)(messagelabs\.com|symanteccloud\.com)$/, "Broadcom / Symantec"],
  [/(^|\.)(trendmicro\.(com|eu)|tmes\.trendmicro\.(com|eu))$/, "Trend Micro"],
  [/(^|\.)(sophos\.com|hydra\.sophos\.com)$/, "Sophos"],
  [/(^|\.)(forcepoint\.net|mailcontrol\.com)$/, "Forcepoint"],
  [/(^|\.)(spamtitan\.com|titanhq\.com)$/, "SpamTitan"],
  [/(^|\.)(yahoodns\.net|yahoo\.com)$/, "Yahoo"],
  [/(^|\.)(icloud\.com|me\.com|mail\.icloud\.com)$/, "Apple iCloud"],
  [/(^|\.)(messagingengine\.com|fastmail\.com)$/, "Fastmail"],
  [/(^|\.)(protonmail\.ch|proton\.me)$/, "Proton Mail"],
  [/(^|\.)(secureserver\.net)$/, "GoDaddy"],
  [/(^|\.)(registrar-servers\.com|privateemail\.com)$/, "Namecheap"],
  [/(^|\.)(emailsrvr\.com)$/, "Rackspace"],
  [/(^|\.)(amazonaws\.com|awsapps\.com)$/, "Amazon (SES / WorkMail)"],
  [/(^|\.)(yandex\.(net|ru)|yandex\.com)$/, "Yandex"],
  [/(^|\.)(mail\.ru)$/, "Mail.ru"],
  [/(^|\.)(qq\.com|exmail\.qq\.com)$/, "Tencent"],
  [/(^|\.)(mxhichina\.com|aliyun\.com)$/, "Alibaba Mail"],
  [/(^|\.)(gmx\.(net|com|de)|web\.de|1and1\.(com|de)|ionos\.(com|de|co\.uk)|kundenserver\.de)$/, "IONOS / GMX"],
  [/(^|\.)(ovh\.net)$/, "OVH"],
  [/(^|\.)(mailgun\.org)$/, "Mailgun"],
  [/(^|\.)(sendgrid\.net)$/, "SendGrid"],
  [/(^|\.)(hostinger\.com|titan\.email)$/, "Hostinger / Titan"],
];

/** Providers counted as secure email gateways in front of the real mailbox. */
export const GATEWAYS = new Set(["Proofpoint", "Mimecast", "Cisco Secure Email", "Barracuda", "Broadcom / Symantec", "Trend Micro", "Sophos", "Forcepoint", "SpamTitan"]);

export function classify(mx: string[]): string {
  for (const host of mx) {
    const h = host.toLowerCase().replace(/\.$/, "");
    for (const [re, name] of RULES) if (re.test(h)) return name;
  }
  return "Other";
}

/** Well-known consumer domains: answered without a request. */
const KNOWN: Record<string, string> = {
  "gmail.com": "Google Workspace", "googlemail.com": "Google Workspace",
  "outlook.com": "Microsoft 365", "hotmail.com": "Microsoft 365", "live.com": "Microsoft 365", "msn.com": "Microsoft 365", "hotmail.co.uk": "Microsoft 365",
  "yahoo.com": "Yahoo", "ymail.com": "Yahoo", "aol.com": "Yahoo",
  "icloud.com": "Apple iCloud", "me.com": "Apple iCloud", "mac.com": "Apple iCloud",
  "proton.me": "Proton Mail", "protonmail.com": "Proton Mail", "zohomail.com": "Zoho Mail",
};

type DohAnswer = { Status: number; Answer?: { type: number; data: string }[] };

async function doh(url: string, signal: AbortSignal): Promise<DohAnswer> {
  const r = await fetch(url, { headers: { accept: "application/dns-json" }, signal });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return (await r.json()) as DohAnswer;
}

const cache = new Map<string, MxResult>();

export async function lookupMx(domain: string, signal: AbortSignal): Promise<MxResult> {
  const hit = cache.get(domain);
  if (hit) return hit;
  if (KNOWN[domain]) return { domain, provider: KNOWN[domain], mx: [], status: "ok", via: "known" };
  const q = encodeURIComponent(domain);
  let data: DohAnswer | null = null;
  let via = "Cloudflare";
  try {
    data = await doh(`https://cloudflare-dns.com/dns-query?name=${q}&type=MX`, signal);
  } catch (e) {
    if (signal.aborted) throw e;
    via = "Google";
    try {
      data = await doh(`https://dns.google/resolve?name=${q}&type=MX`, signal);
    } catch (e2) {
      if (signal.aborted) throw e2;
      return { domain, provider: "", mx: [], status: "error" };
    }
  }
  let res: MxResult;
  if (data.Status === 3) res = { domain, provider: "", mx: [], status: "nxdomain", via };
  else if (data.Status !== 0) res = { domain, provider: "", mx: [], status: "error", via };
  else {
    const mx = (data.Answer ?? [])
      .filter((a) => a.type === 15)
      .map((a) => {
        const [pref, host] = a.data.trim().split(/\s+/);
        return { pref: Number(pref), host: (host ?? "").replace(/\.$/, "") };
      })
      .filter((x) => x.host && x.host !== ".")
      .sort((a, b) => a.pref - b.pref)
      .map((x) => x.host);
    res = mx.length ? { domain, provider: classify(mx), mx, status: "ok", via } : { domain, provider: "", mx: [], status: "nomx", via };
  }
  cache.set(domain, res);
  return res;
}

/** Run `fn` over items with at most `limit` in flight. */
export async function pool<T>(items: T[], limit: number, fn: (x: T) => Promise<void>, signal: AbortSignal) {
  let i = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (i < items.length && !signal.aborted) {
      const x = items[i++];
      await fn(x);
    }
  });
  await Promise.all(workers);
}
