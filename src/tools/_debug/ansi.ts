// ANSI escape sequence parser: SGR colours (16, 256, truecolor), bold, dim, italic, underline,
// inverse, strike, hidden. Other CSI/OSC sequences are dropped. OSC 8 hyperlinks keep their text.

export type Style = { fg?: string; bg?: string; bold?: boolean; dim?: boolean; italic?: boolean; underline?: boolean; inverse?: boolean; strike?: boolean; hidden?: boolean };
export type Span = { text: string; style: Style };

export type PaletteName = "xterm" | "vscode" | "solarized";
export const PALETTES: Record<PaletteName, { colors: string[]; fg: string; bg: string }> = {
  xterm: { colors: ["#000000", "#cd0000", "#00cd00", "#cdcd00", "#0000ee", "#cd00cd", "#00cdcd", "#e5e5e5", "#7f7f7f", "#ff0000", "#00ff00", "#ffff00", "#5c5cff", "#ff00ff", "#00ffff", "#ffffff"], fg: "#e5e5e5", bg: "#000000" },
  vscode: { colors: ["#000000", "#cd3131", "#0dbc79", "#e5e510", "#2472c8", "#bc3fbc", "#11a8cd", "#e5e5e5", "#666666", "#f14c4c", "#23d18b", "#f5f543", "#3b8eea", "#d670d6", "#29b8db", "#e5e5e5"], fg: "#cccccc", bg: "#1e1e1e" },
  solarized: { colors: ["#073642", "#dc322f", "#859900", "#b58900", "#268bd2", "#d33682", "#2aa198", "#eee8d5", "#002b36", "#cb4b16", "#586e75", "#657b83", "#839496", "#6c71c4", "#93a1a1", "#fdf6e3"], fg: "#839496", bg: "#002b36" },
};

function x256(n: number, pal: string[]): string {
  if (n < 16) return pal[n];
  if (n < 232) {
    const i = n - 16;
    const v = [0, 95, 135, 175, 215, 255];
    return rgb(v[Math.floor(i / 36)], v[Math.floor(i / 6) % 6], v[i % 6]);
  }
  const g = 8 + (n - 232) * 10;
  return rgb(g, g, g);
}
const rgb = (r: number, g: number, b: number) => `#${[r, g, b].map((x) => Math.max(0, Math.min(255, x)).toString(16).padStart(2, "0")).join("")}`;

// eslint-disable-next-line no-control-regex
const SEQ = /\u001b\[([0-9;:?]*)([A-Za-z])|\u001b\]8;[^\u0007\u001b]*;([^\u0007\u001b]*)(?:\u0007|\u001b\\)|\u001b\][^\u0007\u001b]*(?:\u0007|\u001b\\)|\u001b[()][A-Za-z0-9]|\u001b[=>78DEHMNOZc]|\u009b([0-9;]*)([A-Za-z])/g;

export function hasAnsi(s: string) {
  // eslint-disable-next-line no-control-regex
  return /\u001b[[\]()]|\u009b/.test(s);
}

/** Also accept escapes that were pasted as text: \e[31m, \x1b[31m, \033[31m, \u001b[31m, ^[[31m. */
export function unescapeLiteral(s: string) {
  return s.replace(/\\(?:e|x1[bB]|033|u001[bB])|\^\[/g, "\u001b");
}

export function parseAnsi(input: string, palette: PaletteName = "vscode", brightBold = false): Span[] {
  const pal = PALETTES[palette].colors;
  const out: Span[] = [];
  let st: Style = {};
  let fgIdx: number | undefined;
  let last = 0;
  const push = (text: string) => {
    if (!text) return;
    // carriage returns without newline: keep the text after the last \r on each line (progress bars)
    text = text.replace(/[^\n]*\r(?!\n)/g, "");
    if (!text) return;
    const style = { ...st };
    if (brightBold && st.bold && fgIdx !== undefined && fgIdx < 8) style.fg = pal[fgIdx + 8];
    const prev = out[out.length - 1];
    if (prev && JSON.stringify(prev.style) === JSON.stringify(style)) prev.text += text;
    else out.push({ text, style });
  };
  SEQ.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = SEQ.exec(input))) {
    push(input.slice(last, m.index));
    last = SEQ.lastIndex;
    const params = m[1] ?? m[4];
    const cmd = m[2] ?? m[5];
    if (m[3] !== undefined) continue; // hyperlink opener/closer: text follows normally
    if (cmd !== "m" || params === undefined) continue;
    const ps = (params === "" ? "0" : params).split(/[;:]/).map((x) => (x === "" ? 0 : Number(x)));
    for (let i = 0; i < ps.length; i++) {
      const p = ps[i];
      if (p === 0) {
        st = {};
        fgIdx = undefined;
      } else if (p === 1) st.bold = true;
      else if (p === 2) st.dim = true;
      else if (p === 3) st.italic = true;
      else if (p === 4) st.underline = true;
      else if (p === 7) st.inverse = true;
      else if (p === 8) st.hidden = true;
      else if (p === 9) st.strike = true;
      else if (p === 21 || p === 22) st.bold = st.dim = false;
      else if (p === 23) st.italic = false;
      else if (p === 24) st.underline = false;
      else if (p === 27) st.inverse = false;
      else if (p === 28) st.hidden = false;
      else if (p === 29) st.strike = false;
      else if (p >= 30 && p <= 37) {
        fgIdx = p - 30;
        st.fg = pal[fgIdx];
      } else if (p === 39) {
        st.fg = undefined;
        fgIdx = undefined;
      } else if (p >= 40 && p <= 47) st.bg = pal[p - 40];
      else if (p === 49) st.bg = undefined;
      else if (p >= 90 && p <= 97) {
        fgIdx = undefined;
        st.fg = pal[p - 90 + 8];
      } else if (p >= 100 && p <= 107) st.bg = pal[p - 100 + 8];
      else if (p === 38 || p === 48) {
        let col: string | undefined;
        if (ps[i + 1] === 5) {
          col = x256(ps[i + 2] ?? 0, pal);
          i += 2;
        } else if (ps[i + 1] === 2) {
          col = rgb(ps[i + 2] ?? 0, ps[i + 3] ?? 0, ps[i + 4] ?? 0);
          i += 4;
        }
        if (p === 38) {
          st.fg = col;
          fgIdx = undefined;
        } else st.bg = col;
      }
    }
  }
  push(input.slice(last));
  return out;
}

export function stripAnsi(s: string) {
  SEQ.lastIndex = 0;
  return s.replace(SEQ, "").replace(/[^\n]*\r(?!\n)/g, "");
}

/** Effective colours for a span, applying inverse and the palette defaults. */
export function colours(s: Style, palette: PaletteName) {
  const p = PALETTES[palette];
  let fg = s.fg;
  let bg = s.bg;
  if (s.inverse) [fg, bg] = [bg ?? p.bg, fg ?? p.fg];
  return { fg, bg };
}

export function cssOf(s: Style, palette: PaletteName): string {
  const { fg, bg } = colours(s, palette);
  const parts: string[] = [];
  if (fg) parts.push(`color:${fg}`);
  if (bg) parts.push(`background-color:${bg}`);
  if (s.bold) parts.push("font-weight:bold");
  if (s.dim) parts.push("opacity:.6");
  if (s.italic) parts.push("font-style:italic");
  const deco = [s.underline && "underline", s.strike && "line-through"].filter(Boolean).join(" ");
  if (deco) parts.push(`text-decoration:${deco}`);
  if (s.hidden) parts.push("visibility:hidden");
  return parts.join(";");
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function toHtml(spans: Span[], palette: PaletteName, o: { mode: "inline" | "classes"; full: boolean }): string {
  const p = PALETTES[palette];
  const body = spans
    .map((sp) => {
      if (o.mode === "inline") {
        const css = cssOf(sp.style, palette);
        return css ? `<span style="${css}">${esc(sp.text)}</span>` : esc(sp.text);
      }
      const cls = classesOf(sp.style, palette);
      const { fg, bg } = colours(sp.style, palette);
      const extra = [fg && !p.colors.includes(fg) ? `color:${fg}` : "", bg && !p.colors.includes(bg) ? `background-color:${bg}` : ""].filter(Boolean).join(";");
      if (!cls && !extra) return esc(sp.text);
      return `<span${cls ? ` class="${cls}"` : ""}${extra ? ` style="${extra}"` : ""}>${esc(sp.text)}</span>`;
    })
    .join("");
  const pre = `<pre class="ansi" style="background:${p.bg};color:${p.fg};padding:12px;font-family:ui-monospace,Menlo,Consolas,monospace;white-space:pre-wrap">${body}</pre>`;
  if (!o.full && o.mode === "inline") return pre;
  const css =
    o.mode === "classes"
      ? `\n<style>\n${p.colors.map((c, i) => `.ansi-fg-${i}{color:${c}}.ansi-bg-${i}{background-color:${c}}`).join("\n")}\n.ansi-b{font-weight:bold}.ansi-d{opacity:.6}.ansi-i{font-style:italic}.ansi-u{text-decoration:underline}.ansi-s{text-decoration:line-through}.ansi-h{visibility:hidden}\n</style>`
      : "";
  if (!o.full) return `${css.trim()}\n${pre}`;
  return `<!doctype html>\n<html>\n<head>\n<meta charset="utf-8">\n<title>Terminal output</title>${css}\n</head>\n<body style="margin:0;background:${p.bg}">\n${pre}\n</body>\n</html>`;
}

function classesOf(s: Style, palette: PaletteName) {
  const p = PALETTES[palette];
  const { fg, bg } = colours(s, palette);
  const c: string[] = [];
  const fi = fg ? p.colors.indexOf(fg) : -1;
  const bi = bg ? p.colors.indexOf(bg) : -1;
  if (fi >= 0) c.push(`ansi-fg-${fi}`);
  if (bi >= 0) c.push(`ansi-bg-${bi}`);
  if (s.bold) c.push("ansi-b");
  if (s.dim) c.push("ansi-d");
  if (s.italic) c.push("ansi-i");
  if (s.underline) c.push("ansi-u");
  if (s.strike) c.push("ansi-s");
  if (s.hidden) c.push("ansi-h");
  return c.join(" ");
}
