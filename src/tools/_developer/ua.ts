// A compact user-agent parser. Order matters: more specific browsers before the ones they imitate.
export type UA = {
  browser: string; browserVersion: string; engine: string; engineVersion: string;
  os: string; osVersion: string; device: "desktop" | "mobile" | "tablet" | "tv" | "console" | "wearable" | "bot" | "unknown";
  vendor: string; model: string; cpu: string; bot: string;
};

const BROWSERS: [RegExp, string][] = [
  [/\b(?:EdgA|EdgiOS|Edg|Edge)\/([\d.]+)/, "Microsoft Edge"],
  [/\bOPR\/([\d.]+)|Opera\/[\d.]+.*Version\/([\d.]+)|\bOPT\/([\d.]+)/, "Opera"],
  [/\bSamsungBrowser\/([\d.]+)/, "Samsung Internet"],
  [/\bYaBrowser\/([\d.]+)/, "Yandex Browser"],
  [/\bVivaldi\/([\d.]+)/, "Vivaldi"],
  [/\bBrave\/([\d.]+)/, "Brave"],
  [/\bUCBrowser\/([\d.]+)/, "UC Browser"],
  [/\bDuckDuckGo\/([\d.]+)/, "DuckDuckGo"],
  [/\bFxiOS\/([\d.]+)/, "Firefox"],
  [/\bCriOS\/([\d.]+)/, "Chrome"],
  [/\bFBAV\/([\d.]+)|\bFBAN\//, "Facebook App"],
  [/\bInstagram ([\d.]+)/, "Instagram App"],
  [/\bLinkedInApp\/([\d.]+)/, "LinkedIn App"],
  [/\bElectron\/([\d.]+)/, "Electron"],
  [/\bHeadlessChrome\/([\d.]+)/, "Headless Chrome"],
  [/\bFirefox\/([\d.]+)/, "Firefox"],
  [/\bChromium\/([\d.]+)/, "Chromium"],
  [/\bChrome\/([\d.]+)/, "Chrome"],
  [/\bMSIE ([\d.]+)|Trident\/.*rv:([\d.]+)/, "Internet Explorer"],
  [/Version\/([\d.]+).*Safari\//, "Safari"],
  [/\bAppleWebKit\/.*Mobile\//, "WebView (iOS)"],
  [/\bcurl\/([\d.]+)/, "curl"],
  [/\bWget\/([\d.]+)/, "Wget"],
  [/\bPostmanRuntime\/([\d.]+)/, "Postman"],
  [/\bpython-requests\/([\d.]+)/, "Python Requests"],
  [/\bnode-fetch|undici|axios\/([\d.]+)/, "Node.js client"],
];

const BOTS: [RegExp, string][] = [
  [/Googlebot/i, "Googlebot"], [/bingbot/i, "Bingbot"], [/DuckDuckBot/i, "DuckDuckBot"], [/YandexBot/i, "YandexBot"], [/Baiduspider/i, "Baiduspider"],
  [/facebookexternalhit|Facebot/i, "Facebook crawler"], [/Twitterbot/i, "Twitterbot"], [/LinkedInBot/i, "LinkedInBot"], [/Slackbot/i, "Slackbot"],
  [/Discordbot/i, "Discordbot"], [/WhatsApp/i, "WhatsApp preview"], [/TelegramBot/i, "TelegramBot"], [/Applebot/i, "Applebot"], [/AhrefsBot/i, "AhrefsBot"],
  [/SemrushBot/i, "SemrushBot"], [/GPTBot/i, "GPTBot"], [/ClaudeBot|Claude-Web/i, "ClaudeBot"], [/PerplexityBot/i, "PerplexityBot"], [/CCBot/i, "Common Crawl"],
  [/bot\b|crawler|spider|crawling/i, "Bot"],
];

const WIN: Record<string, string> = { "10.0": "10/11", "6.3": "8.1", "6.2": "8", "6.1": "7", "6.0": "Vista", "5.1": "XP", "5.2": "XP" };

export function parseUA(ua: string): UA {
  const r: UA = { browser: "", browserVersion: "", engine: "", engineVersion: "", os: "", osVersion: "", device: "unknown", vendor: "", model: "", cpu: "", bot: "" };
  for (const [re, name] of BOTS) if (re.test(ua)) {
    r.bot = name;
    r.device = "bot";
    break;
  }
  for (const [re, name] of BROWSERS) {
    const m = re.exec(ua);
    if (m) {
      r.browser = name;
      r.browserVersion = m.slice(1).find(Boolean) ?? "";
      break;
    }
  }
  // engine
  let m: RegExpExecArray | null;
  if ((m = /\bGecko\/[\d.]+.*\brv:([\d.]+)/.exec(ua)) && !/like Gecko/.test(ua)) (r.engine = "Gecko"), (r.engineVersion = m[1]);
  else if (/\b(?:Chrome|CriOS|Chromium|Edg)\//.test(ua) && !/\b(?:CriOS|EdgiOS|FxiOS)\//.test(ua)) (r.engine = "Blink"), (r.engineVersion = /\b(?:Chrome|Chromium)\/([\d.]+)/.exec(ua)?.[1] ?? "");
  else if ((m = /AppleWebKit\/([\d.]+)/.exec(ua))) (r.engine = "WebKit"), (r.engineVersion = m[1]);
  else if ((m = /Trident\/([\d.]+)/.exec(ua))) (r.engine = "Trident"), (r.engineVersion = m[1]);
  else if ((m = /Presto\/([\d.]+)/.exec(ua))) (r.engine = "Presto"), (r.engineVersion = m[1]);
  // OS
  if ((m = /Windows NT ([\d.]+)/.exec(ua))) (r.os = "Windows"), (r.osVersion = WIN[m[1]] ?? m[1]);
  else if ((m = /Windows Phone(?: OS)? ([\d.]+)/.exec(ua))) (r.os = "Windows Phone"), (r.osVersion = m[1]);
  else if ((m = /(?:iPhone|CPU) OS ([\d_]+)/.exec(ua))) (r.os = /iPad/.test(ua) ? "iPadOS" : "iOS"), (r.osVersion = m[1].replace(/_/g, "."));
  else if ((m = /Android ([\d.]+)/.exec(ua)) || /Android/.test(ua)) (r.os = "Android"), (r.osVersion = m?.[1] ?? "");
  else if ((m = /CrOS \S+ ([\d.]+)/.exec(ua))) (r.os = "ChromeOS"), (r.osVersion = m[1]);
  else if ((m = /Mac OS X ([\d_.]+)/.exec(ua))) (r.os = "macOS"), (r.osVersion = m[1].replace(/_/g, "."));
  else if (/Tizen/.test(ua)) r.os = "Tizen";
  else if (/Web0S|webOS/.test(ua)) r.os = "webOS";
  else if (/PlayStation/.test(ua)) r.os = "PlayStation";
  else if (/Xbox/.test(ua)) r.os = "Xbox";
  else if (/Ubuntu/.test(ua)) r.os = "Ubuntu";
  else if (/Fedora/.test(ua)) r.os = "Fedora";
  else if (/FreeBSD/.test(ua)) r.os = "FreeBSD";
  else if (/Linux/.test(ua)) r.os = "Linux";
  // CPU
  if (/x86_64|x64|Win64|WOW64|amd64/i.test(ua)) r.cpu = "x86-64";
  else if (/aarch64|arm64/i.test(ua)) r.cpu = "ARM64";
  else if (/\barm/i.test(ua)) r.cpu = "ARM";
  else if (/i[3-6]86|x86/i.test(ua)) r.cpu = "x86";
  // device
  if (r.device !== "bot") {
    if (/iPad|Tablet|PlayBook|Silk|Nexus (7|9|10)|SM-T|Tab\b/.test(ua) || (/Android/.test(ua) && !/Mobile/.test(ua))) r.device = "tablet";
    else if (/SmartTV|SMART-TV|Tizen|Web0S|BRAVIA|AppleTV|CrKey|AFT\w|HbbTV|Roku/i.test(ua)) r.device = "tv";
    else if (/PlayStation|Xbox|Nintendo/.test(ua)) r.device = "console";
    else if (/Watch|Wear OS/.test(ua)) r.device = "wearable";
    else if (/Mobi|iPhone|iPod|Android.*Mobile|Windows Phone|BlackBerry|Opera Mini/.test(ua)) r.device = "mobile";
    else if (/Windows|Macintosh|X11|CrOS|Linux/.test(ua)) r.device = "desktop";
  }
  if (/iPhone/.test(ua)) (r.vendor = "Apple"), (r.model = "iPhone");
  else if (/iPad/.test(ua)) (r.vendor = "Apple"), (r.model = "iPad");
  else if (/Macintosh/.test(ua)) (r.vendor = "Apple"), (r.model = "Mac");
  else if ((m = /Android[^;)]*;\s*(?:[a-z]{2}[-_][a-z]{2};\s*)?([^;)]+?)(?:\s+Build\/[^;)]+)?\)/i.exec(ua))) {
    const model = m[1].trim();
    if (model && model !== "K" && !/^Linux|^U$/.test(model)) r.model = model;
    if (/^SM-|Samsung|GT-/i.test(model)) r.vendor = "Samsung";
    else if (/Pixel/.test(model)) r.vendor = "Google";
    else if (/^(Redmi|Mi |M2\d|2\d{3})|Xiaomi|POCO/i.test(model)) r.vendor = "Xiaomi";
    else if (/HUAWEI|^(ELE|VOG|ANE|LYA)-/i.test(model)) r.vendor = "Huawei";
    else if (/OnePlus|^(GM|HD|IN|KB|LE|NE|CPH)\d/i.test(model)) r.vendor = /OnePlus|^(GM|HD|IN|KB|LE|NE)\d/i.test(model) ? "OnePlus" : "OPPO";
    else if (/moto|XT\d/i.test(model)) r.vendor = "Motorola";
  }
  return r;
}

export const SAMPLE_UAS: [string, string][] = [
  ["Chrome / Windows", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"],
  ["Safari / macOS", "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15"],
  ["Safari / iPhone", "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1"],
  ["Chrome / Android", "Mozilla/5.0 (Linux; Android 14; Pixel 8 Pro) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.6778.81 Mobile Safari/537.36"],
  ["Samsung Internet / Galaxy Tab", "Mozilla/5.0 (Linux; Android 13; SM-X710) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/26.0 Chrome/122.0.0.0 Safari/537.36"],
  ["Firefox / Linux", "Mozilla/5.0 (X11; Ubuntu; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0"],
  ["Edge / Windows", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0"],
  ["Googlebot", "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)"],
  ["curl", "curl/8.7.1"],
];
