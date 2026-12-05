// KaTeX (already a dependency) loaded on first use, with its stylesheet. Shared by the latex pack.
type Katex = typeof import("katex").default;
let kP: Promise<Katex> | null = null;

export function loadKatex(): Promise<Katex> {
  if (!kP)
    kP = Promise.all([import("katex"), import("katex/dist/katex.min.css")]).then(([k]) => (k as { default: Katex }).default ?? (k as unknown as Katex));
  return kP;
}

export type Rendered = { html: string; error: string | null; pos: number | null };

/** Render TeX to HTML. On a parse error, returns the message, the character position (when known) and a best-effort render with the error shown in red. */
export function renderTex(k: Katex, tex: string, display: boolean, macros?: Record<string, string>): Rendered {
  const base = { displayMode: display, output: "htmlAndMathml" as const, strict: "ignore" as const, trust: false, macros: macros ? { ...macros } : undefined };
  try {
    return { html: k.renderToString(tex, { ...base, throwOnError: true }), error: null, pos: null };
  } catch (e) {
    const err = e as { message?: string; position?: number; rawMessage?: string };
    let html = "";
    try {
      html = k.renderToString(tex, { ...base, throwOnError: false });
    } catch {
      html = "";
    }
    return { html, error: (err.rawMessage ?? err.message ?? String(e)).replace(/^KaTeX parse error: /, ""), pos: typeof err.position === "number" ? err.position : null };
  }
}

/** Presentation MathML for TeX (KaTeX's MathML output, without the HTML part). Throws on parse errors. */
export function texToMathml(k: Katex, tex: string, display: boolean) {
  const out = k.renderToString(tex, { displayMode: display, output: "mathml", throwOnError: true, strict: "ignore" });
  // KaTeX wraps the <math> in <span class="katex">; strip the wrapper.
  const m = out.match(/<math[\s\S]*<\/math>/);
  return m ? m[0] : out;
}
