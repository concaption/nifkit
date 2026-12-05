import { hexToRgb01, loadPdfLib, pageFrame, toUser } from "./core";
const CSS_FONT = {
    Helvetica: "Helvetica, Arial, sans-serif",
    Times: '"Times New Roman", Times, serif',
    Courier: '"Courier New", Courier, monospace',
};
/** Offset (dx, dy) in a box's local frame, rotated by `angle` degrees counter-clockwise (visual, y-down). */
function rot(dx, dy, angle) {
    const a = (angle * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
    return { x: dx * c + dy * s, y: -dx * s + dy * c };
}
async function color(hex) {
    const { rgb } = await loadPdfLib();
    const [r, g, b] = hexToRgb01(hex);
    return rgb(r, g, b);
}
/**
 * Draws text with a standard PDF font when it can encode the text (Latin), and falls back to a
 * crisp rendered image for any other script (Arabic, CJK, Devanagari...), so every language works.
 */
export async function textPainter(doc, family = "Helvetica", bold = false) {
    const { StandardFonts, degrees } = await loadPdfLib();
    const name = {
        Helvetica: bold ? StandardFonts.HelveticaBold : StandardFonts.Helvetica,
        Times: bold ? StandardFonts.TimesRomanBold : StandardFonts.TimesRoman,
        Courier: bold ? StandardFonts.CourierBold : StandardFonts.Courier,
    }[family];
    const font = await doc.embedFont(name);
    const cssFont = (size) => `${bold ? "bold " : ""}${size}px ${CSS_FONT[family]}`;
    const images = new Map();
    let measureCtx = null;
    const encodable = (text) => {
        try {
            font.encodeText(text);
            return true;
        }
        catch {
            return false;
        }
    };
    const width = (text, size) => {
        if (encodable(text))
            return font.widthOfTextAtSize(text, size);
        measureCtx ??= document.createElement("canvas").getContext("2d");
        measureCtx.font = cssFont(size);
        return measureCtx.measureText(text).width;
    };
    const imageFor = async (text, size, hex) => {
        const key = `${size}|${hex}|${text}`;
        let img = images.get(key);
        if (!img) {
            const k = 4; // supersample so it stays sharp when zoomed
            const w = Math.ceil(width(text, size) * k) + 4, h = Math.ceil(size * 1.3 * k);
            const cv = document.createElement("canvas");
            cv.width = Math.max(1, w);
            cv.height = Math.max(1, h);
            const ctx = cv.getContext("2d");
            ctx.font = cssFont(size * k);
            ctx.fillStyle = hex;
            ctx.textBaseline = "alphabetic";
            ctx.direction = "inherit";
            ctx.fillText(text, 2, size * k);
            const bytes = await new Promise((res) => cv.toBlob(async (b) => res(new Uint8Array(await b.arrayBuffer())), "image/png"));
            img = await doc.embedPng(bytes);
            images.set(key, img);
        }
        return img;
    };
    /**
     * Draw one line of text. (x, y) is the visual top-left of the text box before rotation;
     * `angle` rotates counter-clockwise around the box centre.
     */
    const draw = async (page, text, o) => {
        if (!text)
            return;
        const hex = o.color ?? "#000000";
        const angle = o.angle ?? 0;
        const w = width(text, o.size);
        const h = o.size;
        const cx = o.x + w / 2, cy = o.y + h / 2;
        const prot = pageFrame(page).rot;
        if (encodable(text)) {
            // Baseline sits about 0.78 em below the top of the box for the standard fonts.
            const d = rot(-w / 2, -h / 2 + 0.78 * o.size, angle);
            const p = toUser(page, cx + d.x, cy + d.y);
            page.drawText(text, { x: p.x, y: p.y, size: o.size, font, color: await color(hex), opacity: o.opacity ?? 1, rotate: degrees(prot + angle) });
        }
        else {
            const img = await imageFor(text, o.size, hex);
            const ih = o.size * 1.3;
            const iw = (img.width / img.height) * ih;
            const d = rot(-iw / 2, ih / 2 - 0.08 * o.size, angle);
            const p = toUser(page, cx + d.x, cy + d.y);
            page.drawImage(img, { x: p.x, y: p.y, width: iw, height: ih, opacity: o.opacity ?? 1, rotate: degrees(prot + angle) });
        }
    };
    return { font, width, draw };
}
/** Axis-aligned visual rectangle. */
export async function drawRectV(page, x, y, w, h, o) {
    const { BlendMode } = await loadPdfLib();
    const a = toUser(page, x, y), b = toUser(page, x + w, y + h);
    page.drawRectangle({
        x: Math.min(a.x, b.x),
        y: Math.min(a.y, b.y),
        width: Math.abs(b.x - a.x),
        height: Math.abs(b.y - a.y),
        color: o.fill ? await color(o.fill) : undefined,
        borderColor: o.stroke ? await color(o.stroke) : undefined,
        borderWidth: o.stroke ? (o.strokeWidth ?? 1) : 0,
        opacity: o.opacity ?? 1,
        borderOpacity: o.opacity ?? 1,
        blendMode: o.multiply ? BlendMode.Multiply : undefined,
    });
}
/** Polyline through visual points [x0,y0,x1,y1,...]. */
export async function drawPolylineV(page, pts, o) {
    const { LineCapStyle } = await loadPdfLib();
    const c = await color(o.color);
    if (pts.length === 2)
        pts = [pts[0], pts[1], pts[0] + 0.01, pts[1]];
    for (let i = 0; i + 3 < pts.length; i += 2) {
        const a = toUser(page, pts[i], pts[i + 1]), b = toUser(page, pts[i + 2], pts[i + 3]);
        page.drawLine({ start: a, end: b, thickness: o.width, color: c, opacity: o.opacity ?? 1, lineCap: LineCapStyle.Round });
    }
}
/** Image into a visual box (no extra rotation). */
export async function drawImageV(page, img, x, y, w, h, opacity = 1) {
    const { degrees } = await loadPdfLib();
    const p = toUser(page, x, y + h); // visual bottom-left
    page.drawImage(img, { x: p.x, y: p.y, width: w, height: h, opacity, rotate: degrees(pageFrame(page).rot) });
}
/** Embed a PNG/JPEG data URL or bytes. */
export async function embedImage(doc, src, type) {
    let bytes;
    if (typeof src === "string") {
        const [head, b64] = src.split(",");
        type = head.includes("png") ? "image/png" : "image/jpeg";
        bytes = Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0));
    }
    else
        bytes = src;
    return type === "image/png" ? doc.embedPng(bytes) : doc.embedJpg(bytes);
}
