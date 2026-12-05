// Bounce / NDR classification. Text for each category lives in strings: c_<id>, w_<id> (why), f_<id> (fix).
import type { Kind } from "./smtp-data";

export type Category = { id: string; kind: Kind; re?: RegExp; codes?: string[] };

// Order matters: the first match wins.
export const CATEGORIES: Category[] = [
  { id: "auto", kind: "ok", re: /\b(out of (the )?office|auto(matic)?[- ]?reply|autoreply|on vacation|away from (my|the) (desk|office))\b/i },
  { id: "auth", kind: "block", re: /\b(unauthenticated|dmarc|spf (check|fail|validation)|dkim (fail|signature)|authentication (required|failed) for|not pass(ing)? (dmarc|spf|dkim)|5\.7\.(26|509|515|2[0-4])|tss05)\b/i, codes: ["7.20", "7.21", "7.22", "7.23", "7.24", "7.26", "7.29"] },
  { id: "blocklist", kind: "block", re: /(spamhaus|spamcop|barracuda|uceprotect|sorbs|abuseat|blacklist|blocklist|black list|block list|\blisted (on|in|at)\b|\brbl\b|dnsbl|5\.7\.(60\d|6[1-4]\d|708)|\btss09\b|\bbl21\b|banned sending ip|traffic not accepted from this ip|poor reputation|reputation)/i },
  { id: "ptr", kind: "block", re: /(reverse dns|\bptr\b|rdns|no ptr|5\.7\.25)/i, codes: ["7.25"] },
  { id: "rate", kind: "soft", re: /(rate limit|ratelimit|too many (messages|connections|emails)|throttl|unusual rate|4\.7\.28|tss04|\bts0[1-3]\b|sending limit|exceeded .*limit|4\.7\.5\d\d|try again later|temporarily deferred|deferred due to)/i, codes: ["7.28", "4.5"] },
  { id: "greylist", kind: "soft", re: /(greylist|graylist|grey-list|gray-list|please retry|try again in \d+)/i },
  { id: "spam", kind: "block", re: /(spam|unsolicited|junk|bulk mail|content (rejected|filter)|message (content|rejected due to)|suspicious|phish|malware|virus|url .*(blocked|listed)|policy (reasons|violation))/i },
  { id: "full", kind: "soft", re: /(mailbox (is )?full|over quota|quota exceeded|exceeded (storage|quota)|insufficient (system )?storage|out of storage|storage space|inbox is full)/i, codes: ["2.2"] },
  { id: "disabled", kind: "hard", re: /(account (is )?(disabled|inactive|suspended|deactivated|locked|closed)|mailbox (is )?(disabled|inactive|suspended)|user (account )?(is )?inactive|no longer (active|in use|valid|works here|with))/i, codes: ["2.1", "7.13"] },
  { id: "invalid", kind: "hard", re: /(user unknown|unknown user|no such (user|mailbox|recipient|address)|does not exist|doesn'?t exist|not exist|recipient not found|recipientnotfound|invalid (recipient|mailbox|address)|address rejected|mailbox (not found|unavailable)|unrouteable address|undeliverable address|delivery error: dd|bad destination mailbox|account .* not found|5\.1\.1\b|5\.4\.1\b|5\.1\.10)/i, codes: ["1.1", "1.0", "1.3", "1.6", "1.10"] },
  { id: "domain", kind: "hard", re: /(domain (not found|does not exist|doesn'?t exist)|host (not found|unknown)|nxdomain|no mx|unrouteable domain|name or service not known|unable to route|null mx|dns (error|failure)|could not resolve)/i, codes: ["1.2", "4.4", "1.8"] },
  { id: "size", kind: "hard", re: /(message (size|too (large|big))|too large|size limit|exceeds .*size|attachment .* too)/i, codes: ["3.4", "2.3"] },
  { id: "tls", kind: "hard", re: /(tls (is )?required|must issue a starttls|starttls|encryption (needed|required))/i, codes: ["7.10", "7.11", "7.30"] },
  { id: "relay", kind: "hard", re: /(relay(ing)? (access )?(denied|not permitted|prohibited)|not allowed to relay|authentication required|5\.7\.(57|8)\b|smtp auth)/i, codes: ["7.8", "7.9"] },
  { id: "timeout", kind: "soft", re: /(delivery time expired|retry timeout|timed? ?out|could not be delivered (within|for)|delayed for|has been delayed|connection (refused|reset|timed out))/i, codes: ["4.7", "4.1", "4.2"] },
  { id: "policy", kind: "block", codes: ["7.1", "7.0", "7.2"] },
];

export type Parsed = {
  basic: string | null;
  enhanced: string | null;
  category: Category | null;
  kind: Kind | "unknown";
  recipient: string | null;
  diagnostic: string | null;
  remoteMta: string | null;
  reportingMta: string | null;
  action: string | null;
  provider: string | null;
};

const field = (text: string, name: string) => new RegExp(`^${name}:\\s*(.+(?:\\r?\\n[ \\t].+)*)`, "im").exec(text)?.[1].replace(/\r?\n[ \t]+/g, " ").trim() ?? null;

export function analyzeBounce(text: string): Parsed {
  const status = field(text, "Status");
  const diagnostic = field(text, "Diagnostic-Code");
  const focus = diagnostic ?? text;
  let basic: string | null = null;
  let enhanced: string | null = null;
  const pair = /(?<![\d.])([245]\d\d)[ -]+(?:#)?([245]\.\d{1,3}\.\d{1,3})(?![\d.])/.exec(focus) ?? /(?<![\d.])([245]\d\d)[ -]+(?:#)?([245]\.\d{1,3}\.\d{1,3})(?![\d.])/.exec(text);
  if (pair) {
    basic = pair[1];
    enhanced = pair[2];
  }
  if (!enhanced) enhanced = /(?<![\d.])([245]\.\d{1,3}\.\d{1,3})(?![\d.])/.exec(status ?? "")?.[1] ?? /(?<![\d.])([245]\.\d{1,3}\.\d{1,3})(?![\d.])/.exec(focus)?.[1] ?? null;
  if (!basic) basic = /(?:smtp;\s*|^|\s)([245][0-5]\d)(?=[\s-])(?![\d.])/m.exec(focus)?.[1] ?? null;
  const sd = enhanced ? enhanced.split(".").slice(1).join(".") : "";
  let category: Category | null = null;
  for (const c of CATEGORIES) {
    if ((c.re && c.re.test(focus)) || (c.re && focus !== text && c.re.test(text)) || (c.codes && sd && c.codes.includes(sd))) {
      category = c;
      break;
    }
  }
  const cls = enhanced?.[0] ?? basic?.[0];
  let kind: Parsed["kind"] = category?.kind ?? (cls === "5" ? "hard" : cls === "4" ? "soft" : cls === "2" ? "ok" : "unknown");
  // A 4xx code is always temporary, whatever the words say (except a block that is just deferred).
  if (cls === "4" && (kind === "hard" || kind === "block")) kind = "soft";
  const lower = text.toLowerCase();
  const provider = /google\.com|gmail/.test(lower) ? "Gmail / Google Workspace" : /outlook\.com|protection\.outlook|microsoft|hotmail/.test(lower) ? "Microsoft" : /yahoo|aol\.com|yahoodns/.test(lower) ? "Yahoo / AOL" : /icloud|apple\.com/.test(lower) ? "iCloud" : /zoho/.test(lower) ? "Zoho" : /proofpoint|pphosted/.test(lower) ? "Proofpoint" : /mimecast/.test(lower) ? "Mimecast" : /barracuda/.test(lower) ? "Barracuda" : null;
  const recipient = (field(text, "Final-Recipient") ?? field(text, "Original-Recipient"))?.replace(/^rfc822;\s*/i, "") ?? /<?([A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,})>?/i.exec(text)?.[1] ?? null;
  return {
    basic,
    enhanced,
    category,
    kind,
    recipient,
    diagnostic: diagnostic?.replace(/^smtp;\s*/i, "") ?? null,
    remoteMta: field(text, "Remote-MTA")?.replace(/^dns;\s*/i, "") ?? null,
    reportingMta: field(text, "Reporting-MTA")?.replace(/^dns;\s*/i, "") ?? null,
    action: field(text, "Action"),
    provider,
  };
}
