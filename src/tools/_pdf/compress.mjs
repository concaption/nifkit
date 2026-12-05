import { canvasBlob, loadPdfLib, nextFrame, openPdfLib, openPdfjs, renderPage } from "./core";
/** Remove objects not reachable from the trailer (orphans left by earlier edits). */
export async function dropUnreferenced(doc) {
    const { PDFRef, PDFDict, PDFArray, PDFRawStream } = await loadPdfLib();
    const ctx = doc.context;
    const seen = new Set();
    const stack = [ctx.trailerInfo.Root, ctx.trailerInfo.Info, ctx.trailerInfo.Encrypt].filter(Boolean);
    while (stack.length) {
        const o = stack.pop();
        if (o instanceof PDFRef) {
            const k = o.toString();
            if (seen.has(k))
                continue;
            seen.add(k);
            stack.push(ctx.lookup(o));
        }
        else if (o instanceof PDFDict)
            for (const [, v] of o.entries())
                stack.push(v);
        else if (o instanceof PDFArray)
            for (let i = 0; i < o.size(); i++)
                stack.push(o.get(i));
        else if (o instanceof PDFRawStream)
            stack.push(o.dict);
        else if (o && typeof o === "object" && "dict" in o)
            stack.push(o.dict);
    }
    let removed = 0;
    for (const [ref] of ctx.enumerateIndirectObjects())
        if (!seen.has(ref.toString())) {
            ctx.delete(ref);
            removed++;
        }
    return removed;
}
/** Undo PNG row predictors (Predictor >= 10). */
function unpredict(data, colors, bpc, columns) {
    const bpp = Math.max(1, (colors * bpc) >> 3);
    const row = (columns * colors * bpc + 7) >> 3;
    const rows = Math.floor(data.length / (row + 1));
    const out = new Uint8Array(rows * row);
    for (let r = 0; r < rows; r++) {
        const f = data[r * (row + 1)];
        const src = r * (row + 1) + 1, dst = r * row;
        for (let i = 0; i < row; i++) {
            const x = data[src + i];
            const a = i >= bpp ? out[dst + i - bpp] : 0;
            const b = r > 0 ? out[dst - row + i] : 0;
            const c = r > 0 && i >= bpp ? out[dst - row + i - bpp] : 0;
            let v = x;
            if (f === 1)
                v = x + a;
            else if (f === 2)
                v = x + b;
            else if (f === 3)
                v = x + ((a + b) >> 1);
            else if (f === 4) {
                const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
                v = x + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c);
            }
            out[dst + i] = v & 255;
        }
    }
    return out;
}
export async function compressPdf(bytes, o, progress) {
    const lib = await loadPdfLib();
    const { PDFName, PDFRawStream, PDFNumber, PDFArray, PDFDict, decodePDFRawStream } = lib;
    const N = (s) => PDFName.of(s);
    const doc = await openPdfLib(bytes);
    const removed = await dropUnreferenced(doc);
    const ctx = doc.context;
    const list = ctx.enumerateIndirectObjects().filter(([, x]) => x instanceof PDFRawStream && x.dict.get(N("Subtype")) === N("Image"));
    let replaced = 0;
    if (o) {
        for (const [k, [ref, obj]] of list.entries()) {
            progress?.(k, list.length);
            const s = obj;
            const d = s.dict;
            try {
                const num = (key) => {
                    const v = d.lookup(N(key));
                    return v instanceof PDFNumber ? v.asNumber() : 0;
                };
                const w = num("Width"), h = num("Height");
                if (w < 32 || h < 32 || s.contents.length < 20_000)
                    continue;
                if (d.get(N("ImageMask")) || d.get(N("Decode")) || d.lookup(N("Mask")) instanceof PDFArray)
                    continue;
                if (num("BitsPerComponent") !== 8 && d.get(N("Filter")) !== N("DCTDecode"))
                    continue;
                let cs = d.lookup(N("ColorSpace"));
                let comps = cs === N("DeviceRGB") ? 3 : cs === N("DeviceGray") ? 1 : 0;
                if (cs instanceof PDFArray && cs.lookup(0) === N("ICCBased")) {
                    const icc = cs.lookup(1);
                    const n = icc instanceof PDFRawStream ? icc.dict.lookup(N("N")) : undefined;
                    comps = n instanceof PDFNumber && (n.asNumber() === 1 || n.asNumber() === 3) ? n.asNumber() : 0;
                }
                cs = undefined;
                const filter = d.lookup(N("Filter"));
                const fname = filter instanceof PDFArray && filter.size() === 1 ? filter.lookup(0) : filter;
                let source;
                if (fname === N("DCTDecode")) {
                    if (!comps)
                        continue; // CMYK or unknown
                    source = await createImageBitmap(new Blob([s.contents], { type: "image/jpeg" }));
                }
                else if (fname === N("FlateDecode")) {
                    if (!comps)
                        continue;
                    let raw = decodePDFRawStream(s).decode();
                    const parms = d.lookup(N("DecodeParms"));
                    const pred = parms instanceof PDFDict ? parms.lookup(N("Predictor")) : undefined;
                    const p = pred instanceof PDFNumber ? pred.asNumber() : 1;
                    if (p === 2)
                        continue;
                    if (p >= 10)
                        raw = unpredict(raw, comps, 8, w);
                    if (raw.length < w * h * comps)
                        continue;
                    const id = new ImageData(w, h);
                    for (let i = 0, j = 0; i < w * h; i++, j += comps) {
                        const r = raw[j], g = comps === 3 ? raw[j + 1] : r, b = comps === 3 ? raw[j + 2] : r;
                        id.data[i * 4] = r;
                        id.data[i * 4 + 1] = g;
                        id.data[i * 4 + 2] = b;
                        id.data[i * 4 + 3] = 255;
                    }
                    const c = document.createElement("canvas");
                    c.width = w;
                    c.height = h;
                    c.getContext("2d").putImageData(id, 0, 0);
                    source = c;
                }
                else
                    continue;
                const sc = Math.min(1, o.maxDim / Math.max(w, h));
                const nw = Math.max(1, Math.round(w * sc)), nh = Math.max(1, Math.round(h * sc));
                const cv = document.createElement("canvas");
                cv.width = nw;
                cv.height = nh;
                const c2 = cv.getContext("2d");
                c2.imageSmoothingQuality = "high";
                if (o.grayscale)
                    c2.filter = "grayscale(1)";
                c2.drawImage(source, 0, 0, nw, nh);
                if ("close" in source && typeof source.close === "function")
                    source.close();
                const jpg = new Uint8Array(await (await canvasBlob(cv, "image/jpeg", o.quality)).arrayBuffer());
                cv.width = cv.height = 0;
                if (jpg.length >= s.contents.length * 0.9)
                    continue;
                const nd = d.clone(ctx);
                nd.set(N("Filter"), N("DCTDecode"));
                nd.delete(N("DecodeParms"));
                nd.set(N("Width"), PDFNumber.of(nw));
                nd.set(N("Height"), PDFNumber.of(nh));
                nd.set(N("BitsPerComponent"), PDFNumber.of(8));
                nd.set(N("ColorSpace"), N("DeviceRGB"));
                ctx.assign(ref, PDFRawStream.of(nd, jpg));
                replaced++;
            }
            catch {
                /* leave this image as it was */
            }
            if (k % 4 === 0)
                await nextFrame();
        }
    }
    progress?.(list.length, list.length);
    return { bytes: await doc.save({ useObjectStreams: true }), images: list.length, replaced, removed };
}
/** Replace every page with a JPEG of itself. Smallest result for scans; text stops being selectable. */
export async function rasterizePdf(bytes, dpi, quality, grayscale, progress) {
    const { PDFDocument } = await loadPdfLib();
    const src = await openPdfjs(bytes);
    const out = await PDFDocument.create();
    for (let i = 1; i <= src.numPages; i++) {
        progress?.(i - 1, src.numPages);
        const cv = await renderPage(src, i, dpi / 72);
        if (grayscale) {
            const g = document.createElement("canvas");
            g.width = cv.width;
            g.height = cv.height;
            const gx = g.getContext("2d");
            gx.filter = "grayscale(1)";
            gx.drawImage(cv, 0, 0);
            cv.width = 0;
            cv.height = 0;
            cv.width = g.width;
            cv.height = g.height;
            cv.getContext("2d").drawImage(g, 0, 0);
        }
        const page = await src.getPage(i);
        const vp = page.getViewport({ scale: 1 });
        const img = await out.embedJpg(new Uint8Array(await (await canvasBlob(cv, "image/jpeg", quality)).arrayBuffer()));
        out.addPage([vp.width, vp.height]).drawImage(img, { x: 0, y: 0, width: vp.width, height: vp.height });
        cv.width = cv.height = 0;
        await nextFrame();
    }
    src.destroy();
    progress?.(src.numPages, src.numPages);
    return out.save({ useObjectStreams: true });
}
