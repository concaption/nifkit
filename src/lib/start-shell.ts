// Start page first-paint clock. The page's widgets need client JS (they live in localStorage), so before hydration
// the prerendered HTML showed only the background and the header icons. When the last visit showed a digital clock,
// its time line's exact box and text style are remembered here ("nifkit:start-shell"); a tiny inline script right
// after an empty fixed element in the prerendered HTML fills in the current time at that box before any bundle
// runs. After mount StartPage drops it: at once when the real clock is not exactly there, else just after the real
// one has faded in on top of it, so nothing jumps or blinks. Any mismatch (other locale, window size, theme,
// scrolled, a shared #mode= link, an unreadable hint) leaves the element hidden: then the page looks as before.
// The background itself is painted before JS by theme-script.ts from "nifkit:start-paint" (modes/Background.tsx).

export const SHELL_KEY = "nifkit:start-shell";

type Hint = {
  v: 1;
  /** Path locale it was measured on. */
  p: string;
  /** Intl locale tag and 12/24 h (null = locale default), exactly as the Clock widget formats. */
  t: string;
  h: boolean | null;
  /** Viewport box of the time line: x, y, width, height (CSS px). */
  r: [number, number, number, number];
  /** Viewport size and dark class at measure time: the hint is used only when all match. */
  vw: number;
  vh: number;
  d: boolean;
  /** Resolved text style of the time line. */
  s: string;
};

/** The inline script placed right after the shell element (runs during HTML parsing, before hydration). */
export const shellScript = `try{var e=document.currentScript.previousElementSibling,D=document.documentElement,H=JSON.parse(localStorage.getItem("${SHELL_KEY}")||"null");if(e&&H&&H.v===1&&H.p===location.pathname.split("/")[1]&&H.vw===innerWidth&&H.vh===innerHeight&&H.d===D.classList.contains("dark")&&!scrollY&&location.hash.indexOf("#mode=")!==0&&H.r&&H.r.length===4){var o={hour:"numeric",minute:"2-digit"};if(H.h!==null)o.hour12=H.h;e.textContent=new Intl.DateTimeFormat(H.t,o).format(new Date());e.style.cssText="position:fixed;margin:0;z-index:0;pointer-events:none;overflow:visible;left:"+H.r[0]+"px;top:"+H.r[1]+"px;width:"+H.r[2]+"px;height:"+H.r[3]+"px;"+H.s;e.hidden=false}}catch(x){}`;

const num = (n: number) => Math.round(n * 100) / 100;

/** Remember where the digital clock's time line is (call once it has settled, at scroll 0). */
export function saveShell(el: HTMLElement, pathLocale: string, tag: string, h12: boolean | undefined) {
  try {
    if (window.scrollY !== 0) return;
    const b = el.getBoundingClientRect();
    if (!b.width || !b.height) return;
    const cs = getComputedStyle(el);
    const s = [
      `font-family:${cs.fontFamily}`,
      `font-size:${cs.fontSize}`,
      `font-weight:${cs.fontWeight}`,
      `line-height:${cs.lineHeight}`,
      `letter-spacing:${cs.letterSpacing}`,
      `font-variant-numeric:${cs.fontVariantNumeric}`,
      `font-feature-settings:${cs.fontFeatureSettings}`,
      `color:${cs.color}`,
      `text-shadow:${cs.textShadow}`,
      `text-align:${cs.textAlign}`,
      `direction:${cs.direction}`,
      `unicode-bidi:${cs.unicodeBidi}`,
      `white-space:${cs.whiteSpace}`,
    ].join(";");
    // A style string that could break out of the declaration list is not stored.
    if (/[{}<>]/.test(s)) return;
    const hint: Hint = {
      v: 1,
      p: pathLocale,
      t: tag,
      h: h12 === undefined ? null : h12,
      r: [num(b.left), num(b.top), num(b.width), num(b.height)],
      vw: window.innerWidth,
      vh: window.innerHeight,
      d: document.documentElement.classList.contains("dark"),
      s,
    };
    const next = JSON.stringify(hint);
    if (localStorage.getItem(SHELL_KEY) !== next) localStorage.setItem(SHELL_KEY, next);
  } catch {}
}

/** Forget the hint (the active mode shows no digital clock, or shows it zoomed). */
export function clearShell() {
  try {
    localStorage.removeItem(SHELL_KEY);
  } catch {}
}
