// Mail provider detection from MX host names.
const PROVIDERS: [RegExp, string][] = [
  [/(^|\.)google\.com$|googlemail\.com$/, "Google Workspace / Gmail"],
  [/mail\.protection\.outlook\.com$|outlook\.com$|hotmail\.com$/, "Microsoft 365 / Outlook"],
  [/zoho\.(com|eu|in|com\.au|jp)$/, "Zoho Mail"],
  [/protonmail\.ch$|proton\.me$/, "Proton Mail"],
  [/messagingengine\.com$|fastmail/, "Fastmail"],
  [/icloud\.com$|me\.com$/, "iCloud Mail"],
  [/yahoodns\.net$|yahoo\.com$/, "Yahoo Mail"],
  [/mimecast\.com$/, "Mimecast"],
  [/pphosted\.com$|ppe-hosted\.com$/, "Proofpoint"],
  [/barracudanetworks\.com$/, "Barracuda"],
  [/amazonaws\.com$|amazonses\.com$/, "Amazon SES / WorkMail"],
  [/mailgun\.org$/, "Mailgun"],
  [/sendgrid\.net$/, "SendGrid"],
  [/yandex\.(net|ru)$/, "Yandex Mail"],
  [/secureserver\.net$/, "GoDaddy"],
  [/privateemail\.com$|registrar-servers\.com$/, "Namecheap"],
  [/ovh\.net$/, "OVHcloud"],
  [/hostinger\.com$/, "Hostinger"],
  [/mx\.cloudflare\.net$/, "Cloudflare Email Routing"],
  [/improvmx\.com$/, "ImprovMX"],
  [/forwardemail\.net$/, "Forward Email"],
  [/migadu\.com$/, "Migadu"],
  [/mailbox\.org$/, "mailbox.org"],
  [/ionos\.|1and1\./, "IONOS"],
  [/gmx\.net$|web\.de$/, "GMX / Web.de"],
  [/hostgator\.com$|bluehost\.com$|websitewelcome\.com$/, "Shared hosting (Newfold)"],
  [/titan\.email$/, "Titan Mail"],
  [/mail\.ru$/, "Mail.ru"],
  [/qq\.com$/, "Tencent QQ Mail"],
  [/aliyun\.com$/, "Alibaba Mail"],
];

export function mailProvider(host: string) {
  const h = host.toLowerCase().replace(/\.$/, "");
  for (const [re, name] of PROVIDERS) if (re.test(h)) return name;
  return "";
}
