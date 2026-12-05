// Mail provider fingerprints by MX host (substring match).
export const MX_PROVIDERS: [string, string][] = [
  ["aspmx.l.google.com", "Google Workspace"],
  ["smtp.google.com", "Google Workspace"],
  ["googlemail.com", "Google Workspace"],
  ["google.com", "Google Workspace"],
  ["mail.protection.outlook.com", "Microsoft 365"],
  ["outlook.com", "Microsoft 365"],
  ["zoho", "Zoho Mail"],
  ["mx.cloudflare.net", "Cloudflare Email Routing"],
  ["improvmx", "ImprovMX"],
  ["forwardemail.net", "Forward Email"],
  ["pphosted.com", "Proofpoint"],
  ["mimecast", "Mimecast"],
  ["barracudanetworks", "Barracuda"],
  ["iphmx.com", "Cisco Secure Email"],
  ["secureserver.net", "GoDaddy Email"],
  ["privateemail.com", "Namecheap Private Email"],
  ["titan.email", "Titan"],
  ["hostinger", "Hostinger Mail"],
  ["emailsrvr.com", "Rackspace"],
  ["messagingengine.com", "Fastmail"],
  ["protonmail", "Proton Mail"],
  ["yandex", "Yandex"],
  ["icloud.com", "iCloud"],
  ["migadu", "Migadu"],
  ["mailgun.org", "Mailgun"],
  ["amazonaws.com", "Amazon SES"],
  ["sendgrid.net", "SendGrid"],
  ["ovh.net", "OVH"],
  ["ionos", "IONOS"],
];

export function mxProvider(hosts: string[]): string | null {
  for (const h of hosts) {
    const l = h.toLowerCase();
    const hit = MX_PROVIDERS.find(([k]) => l.includes(k));
    if (hit) return hit[1];
  }
  return null;
}

/** Common DKIM selectors used by mailbox providers and ESPs. */
export const DKIM_SELECTORS = [
  "google", "selector1", "selector2", "default", "k1", "k2", "k3", "s1", "s2", "dkim", "mail", "smtp", "email", "mandrill", "mxvault",
  "zoho", "zmail", "protonmail", "protonmail2", "protonmail3", "fm1", "fm2", "fm3", "mailjet", "pm", "sig1", "hs1", "hs2", "brevo1", "brevo2",
  "kl", "kl2", "everlytickey1", "everlytickey2", "mte1", "x",
];

/** Known tracking-domain CNAME targets of cold email and marketing tools. */
export const TRACKING_TARGETS: { tool: string; target: string; match: string }[] = [
  { tool: "Instantly", target: "prox.itrackly.com", match: "itrackly.com" },
  { tool: "Smartlead", target: "open.sleadtrack.com", match: "sleadtrack.com" },
  { tool: "ReachInbox", target: "custom.trkly.net", match: "trkly.net" },
  { tool: "lemlist", target: "custom.lemlist.com", match: "lemlist.com" },
  { tool: "FoxReach", target: "cname.foxtrk.com", match: "foxtrk.com" },
  { tool: "Salesloft", target: "", match: "salesloft.com" },
  { tool: "HubSpot", target: "", match: "hubspot" },
  { tool: "Mailchimp", target: "", match: "mcsv.net" },
  { tool: "SendGrid", target: "", match: "sendgrid.net" },
  { tool: "Mailgun", target: "", match: "mailgun.org" },
  { tool: "Brevo", target: "", match: "brevo" },
];
