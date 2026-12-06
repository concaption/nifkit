// Voice search: the browser's own speech recognition (Web Speech API), no library.
// Prefers on-device recognition (Chrome's `processLocally`), so audio never leaves the device.
// When a browser can only use its cloud speech service, the caller asks the user first (see VoiceSearch).

type Availability = "available" | "downloadable" | "downloading" | "unavailable";
type Rec = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  processLocally?: boolean;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: ((e: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
};
type RecCtor = {
  new (): Rec;
  available?: (o: { langs: string[]; processLocally: boolean }) => Promise<Availability>;
  install?: (o: { langs: string[]; processLocally: boolean }) => Promise<boolean>;
};

const ctor = (): RecCtor | null => {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: RecCtor; webkitSpeechRecognition?: RecCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
};
export const voiceSupported = () => !!ctor();

// Site locale -> speech language. Bhojpuri and Maithili have no recognizer; Hindi is the closest. Saraiki uses Urdu.
const LANG: Record<string, string> = {
  en: "en-US", ar: "ar-SA", bho: "hi-IN", de: "de-DE", es: "es-ES", fr: "fr-FR", hi: "hi-IN", ja: "ja-JP", kn: "kn-IN",
  ko: "ko-KR", mai: "hi-IN", pl: "pl-PL", pt: "pt-BR", skr: "ur-PK", ta: "ta-IN", te: "te-IN", ur: "ur-PK", vi: "vi-VN", zh: "zh-CN",
};
/** The speech language for a site locale, using the browser's regional variant when it matches (en-GB, es-MX...). */
export function speechLang(locale: string) {
  const nav = typeof navigator !== "undefined" ? navigator.languages ?? [navigator.language] : [];
  return nav.find((l) => l.toLowerCase().split("-")[0] === locale && l.includes("-")) ?? LANG[locale] ?? "en-US";
}

/** Whether recognition can run on this device for the language: "local", "download" (model can be installed), or "cloud". */
export async function voiceMode(lang: string): Promise<"local" | "download" | "cloud"> {
  const C = ctor();
  if (!C?.available) return "cloud";
  try {
    const a = await C.available({ langs: [lang], processLocally: true });
    return a === "available" ? "local" : a === "downloadable" || a === "downloading" ? "download" : "cloud";
  } catch {
    return "cloud";
  }
}
/** Installs the on-device model (must be called from a click). */
export async function installVoice(lang: string) {
  try {
    return !!(await ctor()?.install?.({ langs: [lang], processLocally: true }));
  } catch {
    return false;
  }
}

export type VoiceError = "denied" | "nothing" | "network" | "other";
/** Starts listening once. Returns a stop function. */
export function listen(o: { lang: string; local: boolean; onText: (text: string, final: boolean) => void; onEnd: (error?: VoiceError) => void }) {
  const C = ctor();
  if (!C) {
    o.onEnd("other");
    return () => {};
  }
  const r = new C();
  r.lang = o.lang;
  r.interimResults = true;
  r.continuous = false;
  r.maxAlternatives = 1;
  if (o.local) r.processLocally = true;
  let error: VoiceError | undefined;
  let heard = false;
  r.onresult = (e) => {
    let text = "";
    let final = false;
    for (let i = 0; i < e.results.length; i++) {
      text += e.results[i][0].transcript;
      if (e.results[i].isFinal) final = true;
    }
    heard = heard || !!text.trim();
    o.onText(text.trim(), final);
  };
  r.onerror = (e) => {
    error = e.error === "not-allowed" || e.error === "service-not-allowed" ? "denied" : e.error === "no-speech" ? "nothing" : e.error === "network" ? "network" : e.error === "aborted" ? undefined : "other";
  };
  r.onend = () => o.onEnd(error ?? (heard ? undefined : "nothing"));
  try {
    r.start();
  } catch {
    o.onEnd("other");
  }
  return () => {
    try {
      r.stop();
    } catch {}
  };
}
