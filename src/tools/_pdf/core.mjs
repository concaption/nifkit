import { loadPdfLib, parseRanges, pdfBlob, pdfjs } from "../pdf";
export { loadPdfLib, parseRanges, pdfBlob, pdfjs };
/** Open bytes with pdf.js. The bytes are copied, because pdf.js transfers the buffer to its worker. */
export async function openPdfjs(bytes) {
    const lib = await pdfjs();
    return lib.getDocument({ data: bytes.slice(), isEvalSupported: false }).promise;
}
/** Open bytes with pdf-lib. Bytes from usePdfFile are already decrypted. */
export async function openPdfLib(bytes, opts = {}) {
    const { PDFDocument } = await loadPdfLib();
    return PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: opts.updateMetadata ?? false });
}
export async function saveBlob(doc, objectStreams = true) {
    return pdfBlob(await doc.save({ useObjectStreams: objectStreams }));
}
/** Render one page (1-based) to a new canvas. `scale` 1 = 72 DPI. Extra rotation is added to the page's own. */
export async function renderPage(doc, n, scale, opts = {}) {
    const page = await doc.getPage(n);
    const vp = page.getViewport({ scale, rotation: (page.rotate + (opts.rotation ?? 0)) % 360 });
    const cv = document.createElement("canvas");
    cv.width = Math.max(1, Math.floor(vp.width));
    cv.height = Math.max(1, Math.floor(vp.height));
    const ctx = cv.getContext("2d");
    ctx.fillStyle = opts.background ?? "#fff";
    ctx.fillRect(0, 0, cv.width, cv.height);
    await page.render({ canvasContext: ctx, viewport: vp }).promise;
    page.cleanup();
    return cv;
}
/** Render scaled to fit a target width in CSS pixels. */
export async function renderPageWidth(doc, n, width, opts = {}) {
    const page = await doc.getPage(n);
    const vp = page.getViewport({ scale: 1, rotation: (page.rotate + (opts.rotation ?? 0)) % 360 });
    return renderPage(doc, n, width / vp.width, opts);
}
export const nextFrame = () => new Promise((r) => setTimeout(r, 0));
export function canvasBlob(cv, type = "image/png", quality) {
    return new Promise((res, rej) => cv.toBlob((b) => (b ? res(b) : rej(new Error("encode"))), type, quality));
}
/** [0,1,2,4] -> "1-3, 5" */
export function formatRanges(idx) {
    const s = [...new Set(idx)].sort((a, b) => a - b);
    const out = [];
    for (let i = 0; i < s.length;) {
        let j = i;
        while (j + 1 < s.length && s[j + 1] === s[j] + 1)
            j++;
        out.push(j > i ? `${s[i] + 1}-${s[j] + 1}` : `${s[i] + 1}`);
        i = j + 1;
    }
    return out.join(", ");
}
/** parseRanges that returns null instead of throwing; empty string -> all pages. */
export function tryRanges(s, total, emptyIsAll = true) {
    if (!s.trim())
        return emptyIsAll ? Array.from({ length: total }, (_, i) => i) : [];
    try {
        return parseRanges(s, total);
    }
    catch {
        return null;
    }
}
export function hexToRgb01(hex) {
    const m = hex.replace("#", "").match(/^([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i);
    if (!m)
        return [0, 0, 0];
    return [parseInt(m[1], 16) / 255, parseInt(m[2], 16) / 255, parseInt(m[3], 16) / 255];
}
export const normRot = (a) => (((Math.round(a / 90) * 90) % 360) + 360) % 360;
/**
 * Visual frame of a page as a viewer shows it (crop box + /Rotate).
 * Visual coordinates: points, origin top-left of the page as displayed.
 */
export function pageFrame(page) {
    const box = page.getCropBox();
    const rot = normRot(page.getRotation().angle);
    const swap = rot === 90 || rot === 270;
    return { box, rot, width: swap ? box.height : box.width, height: swap ? box.width : box.height };
}
/** Map a visual point (top-left origin) to PDF user space. */
export function toUser(page, vx, vyTop) {
    const { box, rot, height } = pageFrame(page);
    const vy = height - vyTop; // from the visual bottom
    const W = box.width, H = box.height;
    let x, y;
    if (rot === 90)
        [x, y] = [W - vy, vx];
    else if (rot === 180)
        [x, y] = [W - vx, H - vy];
    else if (rot === 270)
        [x, y] = [vy, H - vx];
    else
        [x, y] = [vx, vy];
    return { x: x + box.x, y: y + box.y };
}
export function dateStamp(d = new Date()) {
    const p = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
