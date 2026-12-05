// Pure canvas drawing for the social image editor. No React here.

export type Fit = "fill" | "fit" | "stretch";
export type BgKind = "color" | "gradient" | "blur" | "none";
export type Shape = "rect" | "circle" | "rounded";

export type TextLayer = {
  id: number;
  text: string;
  font: string;
  /** % of canvas height */
  size: number;
  color: string;
  bold: boolean;
  italic: boolean;
  upper: boolean;
  align: "left" | "center" | "right";
  /** % of canvas width the text may use before wrapping */
  maxWidth: number;
  lineHeight: number;
  outline: number;
  outlineColor: string;
  shadow: boolean;
  box: boolean;
  boxColor: string;
  boxOpacity: number;
  x: number;
  y: number;
  rotate: number;
};

export type Scene = {
  w: number;
  h: number;
  bg: BgKind;
  color1: string;
  color2: string;
  angle: number;
  img: CanvasImageSource | null;
  imgW: number;
  imgH: number;
  fit: Fit;
  zoom: number;
  ox: number;
  oy: number;
  rotation: number;
  flip: boolean;
  tint: number;
  tintColor: string;
  layers: TextLayer[];
  shape: Shape;
  ring: number;
  ringColor: string;
};

export const FONT_STACKS: { value: string; key: string }[] = [
  { value: 'system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif', key: "fontSans" },
  { value: 'Impact, Haettenschweiler, "Arial Narrow Bold", "Arial Black", sans-serif', key: "fontImpact" },
  { value: '"Arial Black", "Helvetica Neue", Arial, sans-serif', key: "fontHeavy" },
  { value: 'Georgia, "Times New Roman", Times, serif', key: "fontSerif" },
  { value: '"Trebuchet MS", "Gill Sans", "Segoe UI", sans-serif', key: "fontHumanist" },
  { value: 'ui-rounded, "SF Pro Rounded", "Arial Rounded MT Bold", "Varela Round", system-ui, sans-serif', key: "fontRounded" },
  { value: '"Segoe Print", "Bradley Hand", "Comic Sans MS", cursive', key: "fontHand" },
  { value: 'ui-monospace, "SF Mono", Menlo, Consolas, "Courier New", monospace', key: "fontMono" },
];

let nextId = 1;
export function newLayer(text: string, patch: Partial<TextLayer> = {}): TextLayer {
  return {
    text,
    font: FONT_STACKS[0].value,
    size: 10,
    color: "#ffffff",
    bold: true,
    italic: false,
    upper: false,
    align: "center",
    maxWidth: 85,
    lineHeight: 1.15,
    outline: 0,
    outlineColor: "#000000",
    shadow: true,
    box: false,
    boxColor: "#000000",
    boxOpacity: 60,
    x: 0.5,
    y: 0.5,
    rotate: 0,
    ...patch,
    id: nextId++,
  };
}

function makeCanvas(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}

/** Image geometry: where the (rotated) image's centre sits and its drawn size. */
function imageRect(s: Scene) {
  const turned = s.rotation % 180 !== 0;
  const iw = turned ? s.imgH : s.imgW;
  const ih = turned ? s.imgW : s.imgH;
  let dw: number;
  let dh: number;
  if (s.fit === "stretch") {
    dw = s.w * s.zoom;
    dh = s.h * s.zoom;
  } else {
    const k = (s.fit === "fill" ? Math.max(s.w / iw, s.h / ih) : Math.min(s.w / iw, s.h / ih)) * s.zoom;
    dw = iw * k;
    dh = ih * k;
  }
  return { cx: s.w / 2 + s.ox * s.w, cy: s.h / 2 + s.oy * s.h, dw, dh, turned };
}

function drawImage(x: CanvasRenderingContext2D, s: Scene) {
  if (!s.img) return;
  const r = imageRect(s);
  x.save();
  x.translate(r.cx, r.cy);
  x.rotate((s.rotation * Math.PI) / 180);
  if (s.flip) x.scale(-1, 1);
  // after rotation, draw in the image's own orientation
  const w = r.turned ? r.dh : r.dw;
  const h = r.turned ? r.dw : r.dh;
  x.imageSmoothingQuality = "high";
  x.drawImage(s.img, -w / 2, -h / 2, w, h);
  x.restore();
}

/** Cross-browser blur (Safari lacks ctx.filter before 18): shrink then scale back up. */
function drawBlurBg(x: CanvasRenderingContext2D, s: Scene) {
  if (!s.img) return;
  const k = Math.max(s.w / s.imgW, s.h / s.imgH) * 1.1;
  const small = makeCanvas(Math.max(8, s.w / 28), Math.max(8, s.h / 28));
  const sx = small.getContext("2d")!;
  sx.imageSmoothingQuality = "high";
  const sw = (s.imgW * k * small.width) / s.w;
  const sh = (s.imgH * k * small.height) / s.h;
  sx.drawImage(s.img, (small.width - sw) / 2, (small.height - sh) / 2, sw, sh);
  x.save();
  x.imageSmoothingEnabled = true;
  x.imageSmoothingQuality = "high";
  x.drawImage(small, 0, 0, s.w, s.h);
  x.fillStyle = "rgba(0,0,0,0.15)";
  x.fillRect(0, 0, s.w, s.h);
  x.restore();
}

function drawBackground(x: CanvasRenderingContext2D, s: Scene) {
  if (s.bg === "none") return;
  if (s.bg === "blur" && s.img) return drawBlurBg(x, s);
  if (s.bg === "gradient") {
    const a = ((s.angle - 90) * Math.PI) / 180;
    const len = Math.abs(s.w * Math.cos(a)) / 2 + Math.abs(s.h * Math.sin(a)) / 2;
    const g = x.createLinearGradient(s.w / 2 - Math.cos(a) * len, s.h / 2 - Math.sin(a) * len, s.w / 2 + Math.cos(a) * len, s.h / 2 + Math.sin(a) * len);
    g.addColorStop(0, s.color1);
    g.addColorStop(1, s.color2);
    x.fillStyle = g;
  } else x.fillStyle = s.color1;
  x.fillRect(0, 0, s.w, s.h);
}

function wrap(x: CanvasRenderingContext2D, text: string, max: number) {
  const out: string[] = [];
  for (const para of text.split("\n")) {
    const words = para.split(/(\s+)/).filter((p) => p.length);
    let line = "";
    for (const w of words) {
      const test = line + w;
      if (line.trim() && x.measureText(test.trimEnd()).width > max && !/^\s+$/.test(w)) {
        out.push(line.trimEnd());
        line = w;
      } else line = test;
    }
    out.push(line.trimEnd());
  }
  return out;
}

export type Box = { id: number; x: number; y: number; w: number; h: number };

function drawLayer(x: CanvasRenderingContext2D, s: Scene, l: TextLayer): Box | null {
  const raw = l.upper ? l.text.toLocaleUpperCase() : l.text;
  if (!raw.trim()) return null;
  const px = (s.h * l.size) / 100;
  x.save();
  x.font = `${l.italic ? "italic " : ""}${l.bold ? "bold " : ""}${px}px ${l.font}`;
  const lines = wrap(x, raw, (s.w * l.maxWidth) / 100);
  const lh = px * l.lineHeight;
  const widths = lines.map((ln) => x.measureText(ln).width);
  const bw = Math.max(1, ...widths);
  const bh = lh * lines.length;
  const pad = px * 0.3;
  const cx = l.x * s.w;
  const cy = l.y * s.h;
  x.translate(cx, cy);
  x.rotate((l.rotate * Math.PI) / 180);
  x.textBaseline = "middle";
  x.textAlign = l.align;
  const ax = l.align === "left" ? -bw / 2 : l.align === "right" ? bw / 2 : 0;
  if (l.box) {
    x.globalAlpha = l.boxOpacity / 100;
    x.fillStyle = l.boxColor;
    const r = Math.min(pad, 24);
    x.beginPath();
    x.roundRect(-bw / 2 - pad, -bh / 2 - pad * 0.6, bw + pad * 2, bh + pad * 1.2, r);
    x.fill();
    x.globalAlpha = 1;
  }
  x.lineJoin = "round";
  lines.forEach((ln, i) => {
    const y = -bh / 2 + lh * (i + 0.5);
    if (l.shadow) {
      x.shadowColor = "rgba(0,0,0,0.55)";
      x.shadowBlur = px * 0.18;
      x.shadowOffsetY = px * 0.06;
    }
    if (l.outline > 0) {
      x.lineWidth = (px * l.outline) / 50;
      x.strokeStyle = l.outlineColor;
      x.strokeText(ln, ax, y);
      x.shadowColor = "transparent";
    }
    x.fillStyle = l.color;
    x.fillText(ln, ax, y);
    x.shadowColor = "transparent";
  });
  x.restore();
  // hit box (axis aligned, ignores rotation: good enough for grabbing)
  return { id: l.id, x: cx - bw / 2 - pad, y: cy - bh / 2 - pad, w: bw + pad * 2, h: bh + pad * 2 };
}

/** Draws the full scene onto `cv` (resized to the scene). Returns text hit boxes. */
export function renderScene(cv: HTMLCanvasElement, s: Scene): Box[] {
  if (cv.width !== s.w) cv.width = s.w;
  if (cv.height !== s.h) cv.height = s.h;
  const x = cv.getContext("2d")!;
  x.clearRect(0, 0, s.w, s.h);
  x.save();
  if (s.shape !== "rect") {
    x.beginPath();
    if (s.shape === "circle") x.ellipse(s.w / 2, s.h / 2, s.w / 2, s.h / 2, 0, 0, Math.PI * 2);
    else x.roundRect(0, 0, s.w, s.h, Math.min(s.w, s.h) * 0.18);
    x.clip();
  }
  drawBackground(x, s);
  drawImage(x, s);
  if (s.tint > 0) {
    x.globalAlpha = s.tint / 100;
    x.fillStyle = s.tintColor;
    x.fillRect(0, 0, s.w, s.h);
    x.globalAlpha = 1;
  }
  const boxes: Box[] = [];
  for (const l of s.layers) {
    const b = drawLayer(x, s, l);
    if (b) boxes.push(b);
  }
  x.restore();
  if (s.ring > 0) {
    const lw = (Math.min(s.w, s.h) * s.ring) / 100;
    x.lineWidth = lw;
    x.strokeStyle = s.ringColor;
    x.beginPath();
    if (s.shape === "circle") x.ellipse(s.w / 2, s.h / 2, s.w / 2 - lw / 2, s.h / 2 - lw / 2, 0, 0, Math.PI * 2);
    else if (s.shape === "rounded") x.roundRect(lw / 2, lw / 2, s.w - lw, s.h - lw, Math.min(s.w, s.h) * 0.18 - lw / 2);
    else x.rect(lw / 2, lw / 2, s.w - lw, s.h - lw);
    x.stroke();
  }
  return boxes;
}

export function renderToBlob(s: Scene, type: string, quality: number): Promise<Blob> {
  const cv = makeCanvas(s.w, s.h);
  renderScene(cv, s);
  // JPEG has no alpha: flatten onto white
  if (type === "image/jpeg") {
    const flat = makeCanvas(s.w, s.h);
    const fx = flat.getContext("2d")!;
    fx.fillStyle = "#ffffff";
    fx.fillRect(0, 0, s.w, s.h);
    fx.drawImage(cv, 0, 0);
    return toBlob(flat, type, quality);
  }
  return toBlob(cv, type, quality);
}

function toBlob(cv: HTMLCanvasElement, type: string, quality: number) {
  return new Promise<Blob>((res, rej) => cv.toBlob((b) => (b ? res(b) : rej(new Error("toBlob failed"))), type, quality));
}

/** Decode an image file, honouring EXIF orientation where the browser supports it. */
export async function loadImage(file: File): Promise<{ img: CanvasImageSource; w: number; h: number }> {
  // SVG goes straight to <img>: Chromium's createImageBitmap can fail on SVG blobs without throwing a useful error.
  const isSvg = /svg/i.test(file.type) || /\.svg$/i.test(file.name);
  if (!isSvg && "createImageBitmap" in window) {
    try {
      const bmp = await createImageBitmap(file, { imageOrientation: "from-image" } as ImageBitmapOptions);
      return { img: bmp, w: bmp.width, h: bmp.height };
    } catch {
      /* fall through (e.g. SVG) */
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = "async";
    img.src = url;
    await img.decode();
    const w = img.naturalWidth || 1024;
    const h = img.naturalHeight || 1024;
    // copy into a canvas so the object URL can be revoked straight away
    const cv = makeCanvas(w, h);
    cv.getContext("2d")!.drawImage(img, 0, 0, w, h);
    return { img: cv, w, h };
  } finally {
    URL.revokeObjectURL(url);
  }
}
