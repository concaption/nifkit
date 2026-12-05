// Burn annotation appearances into page content (used by Flatten PDF).
export const SKIP_ANNOTS = new Set(["Link", "Popup", "Widget"]);

/** Draw each annotation's normal appearance into the page content, then remove it. */
export async function flattenAnnotations(doc: import("pdf-lib").PDFDocument, L: typeof import("pdf-lib")) {
  const { PDFName, PDFDict, PDFArray, PDFNumber, PDFStream, PDFRef } = L;
  for (const page of doc.getPages()) {
    const annots = page.node.Annots();
    if (!annots) continue;
    const keep: import("pdf-lib").PDFObject[] = [];
    const ops: string[] = [];
    for (let i = 0; i < annots.size(); i++) {
      const raw = annots.get(i);
      const a = annots.lookup(i);
      if (!(a instanceof PDFDict)) continue;
      const st = a.lookup(PDFName.of("Subtype"));
      const type = st instanceof PDFName ? st.decodeText() : "";
      const flags = a.lookup(PDFName.of("F"));
      const hidden = flags instanceof PDFNumber && (flags.asNumber() & 2) !== 0;
      if (SKIP_ANNOTS.has(type)) {
        keep.push(raw);
        continue;
      }
      const ap = a.lookup(PDFName.of("AP"));
      let nRef = ap instanceof PDFDict ? ap.get(PDFName.of("N")) : undefined;
      const nObj = nRef instanceof PDFRef ? doc.context.lookup(nRef) : nRef;
      if (nObj instanceof PDFDict && !(nObj instanceof PDFStream)) {
        const as = a.lookup(PDFName.of("AS"));
        nRef = as instanceof PDFName ? nObj.get(as) : undefined;
      }
      const stream = nRef instanceof PDFRef ? doc.context.lookup(nRef) : undefined;
      const rect = a.lookup(PDFName.of("Rect"));
      if (hidden || !(stream instanceof PDFStream) || !(rect instanceof PDFArray) || !(nRef instanceof PDFRef)) {
        if (hidden) continue; // hidden annotations vanish
        keep.push(raw);
        continue;
      }
      const r = rect.asArray().map((v) => (v instanceof PDFNumber ? v.asNumber() : 0));
      const bb = stream.dict.lookup(PDFName.of("BBox"));
      const b = bb instanceof PDFArray ? bb.asArray().map((v) => (v instanceof PDFNumber ? v.asNumber() : 0)) : [0, 0, r[2] - r[0], r[3] - r[1]];
      const mx = stream.dict.lookup(PDFName.of("Matrix"));
      const m = mx instanceof PDFArray ? mx.asArray().map((v) => (v instanceof PDFNumber ? v.asNumber() : 0)) : [1, 0, 0, 1, 0, 0];
      // Transformed BBox corners -> fit to Rect (PDF 32000 12.5.5).
      const pts = [
        [b[0], b[1]],
        [b[2], b[1]],
        [b[0], b[3]],
        [b[2], b[3]],
      ].map(([x, y]) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]);
      const xs = pts.map((p) => p[0]),
        ys = pts.map((p) => p[1]);
      const bx = Math.min(...xs),
        by = Math.min(...ys),
        bw = Math.max(...xs) - bx || 1,
        bh = Math.max(...ys) - by || 1;
      const rx = Math.min(r[0], r[2]),
        ry = Math.min(r[1], r[3]);
      const sx = Math.abs(r[2] - r[0]) / bw,
        sy = Math.abs(r[3] - r[1]) / bh;
      if (!stream.dict.has(PDFName.of("Subtype"))) stream.dict.set(PDFName.of("Subtype"), PDFName.of("Form"));
      if (!stream.dict.has(PDFName.of("Type"))) stream.dict.set(PDFName.of("Type"), PDFName.of("XObject"));
      const xName = page.node.newXObject("FlatAnnot", nRef);
      ops.push(`q ${sx} 0 0 ${sy} ${rx - bx * sx} ${ry - by * sy} cm ${xName.asString()} Do Q`);
    }
    if (ops.length) {
      page.node.normalize();
      const start = doc.context.register(doc.context.flateStream("q\n"));
      const end = doc.context.register(doc.context.flateStream("\nQ\n" + ops.join("\n")));
      page.node.wrapContentStreams(start, end);
    }
    if (keep.length) page.node.set(PDFName.of("Annots"), doc.context.obj(keep));
    else page.node.delete(PDFName.of("Annots"));
  }
}
