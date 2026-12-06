// Cloudflare Turnstile (spam check) for the Feedback dialog.
// Active only when the build sets NEXT_PUBLIC_TURNSTILE_SITE_KEY; without it (forks, local dev) nothing here runs
// and the form behaves as before. The script is fetched the first time the dialog opens, never on page load.
// A Content Security Policy, if one is ever added, needs script-src and frame-src https://challenges.cloudflare.com.

export const TURNSTILE_SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY || "";

const SRC = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

export type TurnstileApi = {
  render(el: HTMLElement, options: Record<string, unknown>): string | null | undefined;
  reset(id?: string): void;
  remove(id?: string): void;
};

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

let loading: Promise<TurnstileApi> | null = null;

/** Loads the Turnstile script once. A failed load is forgotten so the next call tries again. */
export function loadTurnstile(): Promise<TurnstileApi> {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  if (loading) return loading;
  loading = new Promise<TurnstileApi>((resolve, reject) => {
    const s = document.createElement("script");
    s.src = SRC;
    s.async = true;
    const fail = () => {
      s.remove();
      loading = null;
      reject(new Error("turnstile"));
    };
    s.onload = () => (window.turnstile ? resolve(window.turnstile) : fail());
    s.onerror = fail;
    document.head.appendChild(s);
  });
  return loading;
}

// Languages Turnstile ships (two-letter forms). Anything else (e.g. ur) uses "auto", the visitor's browser language.
const LANGS = new Set(
  "ar bg zh hr cs da nl en fa fi fr de el he hi hu id it ja ko lt ms nb pl pt ro ru sr sk sl es sw sv tl th tr uk vi".split(" "),
);

export function turnstileLanguage(locale: string): string {
  if (locale === "zh") return "zh-cn";
  return LANGS.has(locale) ? locale : "auto";
}

/** Follows the site theme (the `dark` class set by the theme script), not just the OS setting. */
export function turnstileTheme(): "dark" | "light" {
  return document.documentElement.classList.contains("dark") ? "dark" : "light";
}
