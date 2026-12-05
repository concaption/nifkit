// LaTeX -> standalone SVG with MathJax 3 (mathjax-full, Apache-2.0), loaded on first use. The SVG has the glyphs as
// paths (no fonts), so it can be saved as .svg or drawn onto a canvas for PNG without any font loading.
type Conv = (tex: string, display: boolean) => string;
let convP: Promise<Conv> | null = null;

export function loadMathJax(): Promise<Conv> {
  if (!convP)
    convP = (async () => {
      const [{ mathjax }, { TeX }, { SVG }, { liteAdaptor }, { RegisterHTMLHandler }, { AllPackages }] = await Promise.all([
        import("mathjax-full/js/mathjax.js"),
        import("mathjax-full/js/input/tex.js"),
        import("mathjax-full/js/output/svg.js"),
        import("mathjax-full/js/adaptors/liteAdaptor.js"),
        import("mathjax-full/js/handlers/html.js"),
        import("mathjax-full/js/input/tex/AllPackages.js"),
      ]);
      const adaptor = liteAdaptor();
      RegisterHTMLHandler(adaptor);
      const packages = AllPackages.filter((p: string) => !["bussproofs", "autoload", "require", "setoptions", "noundefined", "noerrors"].includes(p));
      const doc = mathjax.document("", {
        InputJax: new TeX({ packages, formatError: (_jax: unknown, err: { message: string }) => { throw new Error(err.message); } }),
        OutputJax: new SVG({ fontCache: "none" }),
      });
      return (tex: string, display: boolean) => {
        const node = doc.convert(tex, { display, em: 16, ex: 8, containerWidth: 1280 });
        // The container is <mjx-container><svg ...></svg></mjx-container>; keep only the svg.
        const html = adaptor.innerHTML(node);
        if (/data-mjx-error|merror/.test(html)) {
          const m = html.match(/data-mjx-error="([^"]*)"/);
          throw new Error(m ? m[1] : "TeX error");
        }
        return html;
      };
    })();
  return convP;
}

export type SvgOpts = { display?: boolean; color?: string; padding?: number; background?: string | null };

/**
 * TeX -> self-contained SVG string with explicit pixel width/height (1 ex = 8 px), colour and optional padding and
 * background. Throws on TeX errors.
 */
export async function texToSvg(tex: string, o: SvgOpts = {}) {
  const conv = await loadMathJax();
  let svg = conv(tex, o.display ?? true);
  const exW = parseFloat(svg.match(/width="([\d.]+)ex"/)?.[1] ?? "1");
  const exH = parseFloat(svg.match(/height="([\d.]+)ex"/)?.[1] ?? "1");
  const vb = (svg.match(/viewBox="([^"]+)"/)?.[1] ?? "0 0 1 1").split(/\s+/).map(Number);
  const pad = o.padding ?? 0;
  const w = exW * 8, h = exH * 8;
  // Express padding in viewBox units so it scales with the drawing.
  const ux = vb[2] / w, uy = vb[3] / h;
  const nvb = [vb[0] - pad * ux, vb[1] - pad * uy, vb[2] + 2 * pad * ux, vb[3] + 2 * pad * uy];
  const W = +(w + 2 * pad).toFixed(3), H = +(h + 2 * pad).toFixed(3);
  svg = svg
    .replace(/ style="[^"]*"/, "")
    .replace(/width="[\d.]+ex"/, `width="${W}"`)
    .replace(/height="[\d.]+ex"/, `height="${H}"`)
    .replace(/viewBox="[^"]+"/, `viewBox="${nvb.map((n) => +n.toFixed(2)).join(" ")}"`)
    .replace(/currentColor/g, o.color ?? "#000000");
  if (!/xmlns="http:\/\/www.w3.org\/2000\/svg"/.test(svg)) svg = svg.replace("<svg", '<svg xmlns="http://www.w3.org/2000/svg"');
  if (!/xmlns:xlink/.test(svg)) svg = svg.replace("<svg", '<svg xmlns:xlink="http://www.w3.org/1999/xlink"');
  if (o.background) svg = svg.replace(/(<svg[^>]*>)/, `$1<rect x="${nvb[0]}" y="${nvb[1]}" width="${nvb[2]}" height="${nvb[3]}" fill="${o.background}"/>`);
  return { svg, width: W, height: H };
}

/** Rasterise an SVG string to a PNG blob at `scale` x its pixel size. */
export async function svgToPng(svg: string, width: number, height: number, scale = 2): Promise<Blob> {
  const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
  try {
    const img = new Image();
    img.decoding = "async";
    await new Promise<void>((res, rej) => {
      img.onload = () => res();
      img.onerror = () => rej(new Error("image"));
      img.src = url;
    });
    const cv = document.createElement("canvas");
    cv.width = Math.max(1, Math.ceil(width * scale));
    cv.height = Math.max(1, Math.ceil(height * scale));
    const ctx = cv.getContext("2d")!;
    ctx.drawImage(img, 0, 0, cv.width, cv.height);
    return await new Promise<Blob>((res, rej) => cv.toBlob((b) => (b ? res(b) : rej(new Error("png"))), "image/png"));
  } finally {
    URL.revokeObjectURL(url);
  }
}
