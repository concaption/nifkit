// Invitation logic: kinds, sizes, how many fit on a sheet, the text to send, the calendar file, and drawing.
import { drawMotif, drawPattern, ARTS, type ArtId } from "./cardart";
import { FONTS, PALETTES, PAPER, PHOTO_SHAPES, clamp, drawPhoto, drawPicture, fontStack, hex, inkOf, lead, luma, nameList, pick, text, NAME, type FontId, type PaletteId, type PaperId, type PhotoShape, type Pic } from "./card";
import { fold, icsText } from "./party";
import { isRtl, wrapLines } from "./text";

export const KINDS = ["birthday", "kids", "wedding", "engagement", "babyshower", "graduation", "housewarming", "dinner", "newyear", "christmas", "eid", "diwali", "event"] as const;
export type Kind = (typeof KINDS)[number];
const DEFAULTS: Record<Kind, [ArtId, PaletteId, FontId]> = {
  birthday: ["balloons", "party", "righteous"],
  kids: ["cake", "sky", "comfortaa"],
  wedding: ["flowers", "sage", "playfair-display"],
  engagement: ["rings", "blush", "playfair-display"],
  babyshower: ["moon", "sky", "comfortaa"],
  graduation: ["cap", "sky", "montserrat"],
  housewarming: ["gifts", "party", "pacifico"],
  dinner: ["confetti", "emerald", "playfair-display"],
  newyear: ["fireworks", "night", "righteous"],
  christmas: ["tree", "forest", "playfair-display"],
  eid: ["crescent", "emerald", "playfair-display"],
  diwali: ["diyas", "marigold", "pacifico"],
  event: ["stars", "mono", "montserrat"],
};
export const LAYOUTS = ["top", "frame", "plate", "simple"] as const;
export type Layout = (typeof LAYOUTS)[number];

/** Screen sizes are in pixels, paper sizes in mm. */
export const SIZES = { story: [1080, 1920, "px"], post: [1080, 1350, "px"], square: [1080, 1080, "px"], "5x7": [127, 177.8, "mm"], a6: [105, 148, "mm"], a5: [148, 210, "mm"] } as const;
export type SizeId = keyof typeof SIZES;
export const SIZE_IDS = Object.keys(SIZES) as SizeId[];

export type InviteDoc = {
  v: 1;
  kind: Kind;
  dear: string;
  intro: string;
  title: string;
  host: string;
  date: string;
  time: string;
  end: string;
  place: string;
  address: string;
  note: string;
  rsvpBy: string;
  rsvp: string;
  link: string;
  names: string;
  art: ArtId;
  seed: number;
  palette: PaletteId;
  bg: string;
  ink: string;
  layout: Layout;
  font: FontId;
  body: FontId;
  scale: number;
  size: SizeId;
  paper: PaperId;
  photo: string;
  shape: PhotoShape;
  zoom: number;
  px: number;
  py: number;
};
type Str = Record<string, string>;

export function newInvite(t: Str, date: string, kind: Kind = "birthday"): InviteDoc {
  const [art, palette, font] = DEFAULTS[kind];
  return { v: 1, kind, dear: t.dearDefault ?? "", intro: t[`intro_${kind}`] ?? "", title: t[`title_${kind}`] ?? "", host: "", date, time: "18:00", end: "", place: "", address: "", note: "", rsvpBy: "", rsvp: "", link: "", names: "", art, seed: 1, palette, bg: "", ink: "", layout: "top", font, body: "montserrat", scale: 100, size: "story", paper: "a4", photo: "", shape: "circle", zoom: 1, px: 0.5, py: 0.5 };
}

/** New art, colours and font; words the user typed stay. */
export function switchKind(d: InviteDoc, kind: Kind, t: Str): InviteDoc {
  const [art, palette, font] = DEFAULTS[kind];
  const word = (k: "intro" | "title") => (!d[k].trim() || d[k] === t[`${k}_${d.kind}`] ? (t[`${k}_${kind}`] ?? "") : d[k]);
  return { ...d, kind, art, palette, font, bg: "", ink: "", intro: word("intro"), title: word("title") };
}

const day = (v: unknown) => (typeof v === "string" && /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(v) ? v : "");
const hhmm = (v: unknown) => (typeof v === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? v : "");

export function parseInvite(v: unknown): InviteDoc | null {
  const o = v as Partial<InviteDoc> | null;
  if (!o || typeof o !== "object" || o.v !== 1 || !KINDS.includes(o.kind as Kind)) return null;
  return {
    v: 1,
    kind: o.kind as Kind,
    dear: text(o.dear, 120),
    intro: text(o.intro, 200),
    title: text(o.title, 120),
    host: text(o.host, 160),
    date: day(o.date),
    time: hhmm(o.time),
    end: hhmm(o.end),
    place: text(o.place, 120),
    address: text(o.address, 200),
    note: text(o.note, 400),
    rsvpBy: day(o.rsvpBy),
    rsvp: text(o.rsvp, 160),
    link: text(o.link, 600),
    names: text(o.names, 3000),
    art: pick(ARTS, o.art, "none"),
    seed: Math.round(clamp(o.seed, 1, 1e6, 1)),
    palette: pick(PALETTES.map((p) => p.id), o.palette, "party"),
    bg: hex(o.bg),
    ink: hex(o.ink),
    layout: pick(LAYOUTS, o.layout, "top"),
    font: pick(FONTS, o.font, "righteous"),
    body: pick(FONTS, o.body, "montserrat"),
    scale: clamp(o.scale, 50, 150, 100),
    size: pick(SIZE_IDS, o.size, "story"),
    paper: o.paper === "letter" ? "letter" : "a4",
    photo: /^iv-[\w-]{1,40}$/.test(text(o.photo, 60)) ? (o.photo as string) : "",
    shape: pick(PHOTO_SHAPES, o.shape, "circle"),
    zoom: clamp(o.zoom, 1, 4, 1),
    px: clamp(o.px, 0, 1, 0.5),
    py: clamp(o.py, 0, 1, 0.5),
  };
}

/* ------------------------------------------------------------ words */

export type Lines = { dear: string; intro: string; title: string; host: string; date: string; time: string; place: string; address: string; note: string; rsvp: string; scan: string };

/** Midday, so no time zone can move the day. */
const asDate = (iso: string, time = "12:00") => new Date(`${iso}T${time}:00`);
export function dateText(iso: string, locale: string) {
  return iso ? asDate(iso).toLocaleDateString(locale, { weekday: "long", year: "numeric", month: "long", day: "numeric" }) : "";
}
export function timeText(iso: string, a: string, b: string, locale: string) {
  if (!a) return "";
  const f = new Intl.DateTimeFormat(locale, { hour: "numeric", minute: "2-digit" });
  const one = (t: string) => f.format(asDate(iso || "2026-01-01", t));
  return b ? `${one(a)} – ${one(b)}` : one(a);
}

const fill = (s: string, v: Str) => s.replace(/\{(\w+)\}/g, (m, k) => v[k] ?? m);

export function linesFor(d: InviteDoc, name: string, t: Str, locale: string): Lines {
  const by = d.rsvpBy ? asDate(d.rsvpBy).toLocaleDateString(locale, { month: "long", day: "numeric" }) : "";
  const who = d.rsvp.trim();
  const rsvp = by && who ? fill(t.rsvpBoth, { date: by, who }) : by ? fill(t.rsvpDate, { date: by }) : who ? fill(t.rsvpWho, { who }) : "";
  const put = (s: string) => (name ? s.split(NAME).join(name) : s.replace(/\s*\{name\}/g, "")).trim();
  return {
    // Without a name "Dear ," would look unfinished, so the greeting is left out.
    dear: !name && d.dear.includes(NAME) ? "" : put(d.dear),
    intro: put(d.intro),
    title: put(d.title),
    host: d.host.trim() ? fill(t.hostedBy, { host: d.host.trim() }) : "",
    date: dateText(d.date, locale),
    time: timeText(d.date, d.time, d.end, locale),
    place: d.place.trim(),
    address: d.address.trim(),
    note: put(d.note),
    rsvp,
    scan: d.link.trim() ? t.scan : "",
  };
}

/** A link typed without https:// still has to open. */
export function cleanLink(s: string) {
  const x = s.trim();
  return !x || /^[a-z][a-z0-9+.-]*:/i.test(x) ? x : /^[^\s/]+\.[^\s]{2,}/.test(x) ? `https://${x}` : x;
}

/** The invitation as a chat message. */
export function message(l: Lines, link: string) {
  return [
    [l.dear],
    [l.intro, l.title, l.host],
    [[l.date, l.time].filter(Boolean).join(", "), l.place, l.address],
    [l.note],
    [l.rsvp, cleanLink(link)],
  ]
    .map((x) => x.filter(Boolean).join("\n"))
    .filter(Boolean)
    .join("\n\n");
}

/** Calendar file in "floating" time: the clock at the place of the event. */
export function inviteIcs(d: InviteDoc, l: Lines, stamp: string, uid: string): string {
  const c = (s: string) => s.replace(/[-:]/g, "");
  const next = (iso: string, n = 1) => {
    const x = new Date(`${iso}T00:00:00Z`);
    x.setUTCDate(x.getUTCDate() + n);
    return x.toISOString().slice(0, 10);
  };
  let when: string[];
  if (d.time) {
    let end = d.end;
    let endDay = d.date;
    if (!end) {
      // No end given: three hours.
      const h = +d.time.slice(0, 2) + 3;
      end = `${String(h % 24).padStart(2, "0")}${d.time.slice(2)}`;
      if (h >= 24) endDay = next(d.date);
    } else if (end <= d.time) endDay = next(d.date);
    when = [`DTSTART:${c(d.date)}T${c(d.time)}00`, `DTEND:${c(endDay)}T${c(end)}00`];
  } else when = [`DTSTART;VALUE=DATE:${c(d.date)}`, `DTEND;VALUE=DATE:${c(next(d.date))}`];
  const place = [l.place, l.address].filter(Boolean).join(", ");
  const about = [l.note, l.rsvp, cleanLink(d.link)].filter(Boolean).join("\n");
  return (
    ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Nifkit//Invitation maker//EN", "CALSCALE:GREGORIAN", "BEGIN:VEVENT", `UID:${uid}@invitation.nifkit`, `DTSTAMP:${stamp}`, ...when, `SUMMARY:${icsText(l.title || l.intro || "Event")}`, ...(place ? [`LOCATION:${icsText(place)}`] : []), ...(about ? [`DESCRIPTION:${icsText(about)}`] : []), "END:VEVENT", "END:VCALENDAR"]
      .map(fold)
      .join("\r\n") + "\r\n"
  );
}

/* ------------------------------------------------------------ paper */

/** As many copies as fit on a sheet, turned whichever way holds more, in mm. */
export function onSheet(size: SizeId, paper: PaperId) {
  const [w, h] = SIZES[size];
  const [pw, ph] = PAPER[paper];
  const grid = (W: number, H: number) => ({ W, H, cols: Math.floor(W / w + 0.001), rows: Math.floor(H / h + 0.001) });
  const a = grid(pw, ph);
  const b = grid(ph, pw);
  const { W, H, cols, rows } = b.cols * b.rows > a.cols * a.rows ? b : a;
  const x0 = (W - cols * w) / 2;
  const y0 = (H - rows * h) / 2;
  return { w: W, h: H, spots: Array.from({ length: cols * rows }, (_, i) => ({ x: x0 + (i % cols) * w, y: y0 + Math.floor(i / cols) * h })) };
}

/* ------------------------------------------------------------ drawing */

type G = CanvasRenderingContext2D;
export type Qr = { size: number; data: ArrayLike<number | boolean> } | null;
type Block = { text: string; size: number; font: string; lh: number; gap: number; rule?: boolean; soft?: boolean };

/** Stack centred lines at their relative sizes, all made smaller together until they fit. Returns the scale used. */
function stack(g: G, all: Block[], x: number, y: number, w: number, h: number, u: number, color: string, accent: string, sc: number) {
  const blocks = all.filter((b) => b.text);
  if (!blocks.length || h <= 0) return;
  for (let s = sc; s > 0.12; s *= 0.95) {
    let total = 0;
    let ok = true;
    const set = blocks.map((b, i) => {
      const px = b.size * u * s;
      g.font = `400 ${px}px ${b.font}`;
      if (s > 0.35 && b.text.split(/\s+/).some((q) => g.measureText(q).width > w)) ok = false;
      const lines = wrapLines(g, b.text, w);
      const gap = i ? b.gap * u * s : 0;
      total += gap + lines.length * px * b.lh;
      return { b, px, lines, gap };
    });
    if (!ok || total > h) continue;
    let ty = y + (h - total) / 2;
    g.save();
    g.textAlign = "center";
    g.textBaseline = "middle";
    for (const { b, px, lines, gap } of set) {
      if (b.rule && gap) {
        g.fillStyle = accent;
        g.fillRect(x + w / 2 - u * 0.07, ty + gap / 2 - u * 0.003, u * 0.14, u * 0.006);
      }
      ty += gap;
      g.font = `400 ${px}px ${b.font}`;
      g.fillStyle = color;
      g.globalAlpha = b.soft ? 0.85 : 1;
      g.direction = isRtl(b.text) ? "rtl" : "ltr";
      for (const line of lines) {
        g.fillText(line, x + w / 2, ty + (px * b.lh) / 2);
        ty += px * b.lh;
      }
    }
    g.restore();
    return;
  }
}

/** Draw the invitation at (0,0), `w` x `h` in canvas units. */
export function drawInvite(g: G, d: InviteDoc, l: Lines, w: number, h: number, pic: Pic, qr: Qr) {
  const p = inkOf(d);
  const u = Math.min(w, h * 0.72);
  const m = w * 0.09;
  const body = Object.values(l).join(" ").replace(l.title, "");
  const fb = fontStack(d.body, body);
  const lb = Math.max(1.25, lead(d.body));
  const blocks: Block[] = [
    { text: l.dear, size: 0.044, font: fb, lh: lb, gap: 0 },
    { text: l.intro, size: 0.042, font: fb, lh: lb, gap: 0.018, soft: true },
    { text: l.title, size: 0.115, font: fontStack(d.font, l.title), lh: lead(d.font), gap: 0.02 },
    { text: l.host, size: 0.04, font: fb, lh: lb, gap: 0.016, soft: true },
    { text: l.date, size: 0.052, font: fb, lh: lb, gap: 0.075, rule: true },
    { text: l.time, size: 0.048, font: fb, lh: lb, gap: 0.006 },
    { text: l.place, size: 0.048, font: fb, lh: lb, gap: 0.034 },
    { text: l.address, size: 0.037, font: fb, lh: lb, gap: 0.004, soft: true },
    { text: l.note, size: 0.036, font: fb, lh: lb, gap: 0.034, soft: true },
    { text: l.rsvp, size: 0.038, font: fb, lh: lb, gap: 0.034 },
  ];
  const sc = d.scale / 100;
  g.save();
  g.beginPath();
  g.rect(0, 0, w, h);
  g.clip();
  g.fillStyle = p.bg;
  g.fillRect(0, 0, w, h);
  // Phones cover the top and bottom of a story with their own buttons.
  const edge = h / w > 1.6 ? h * 0.07 : m * 0.8;

  /** The words, with the QR code (if any) under them. */
  const words = (x: number, y: number, bw: number, bh: number) => {
    const q = qr ? Math.min(u * 0.2, bh * 0.22) : 0;
    const cap = q ? u * 0.05 : 0;
    stack(g, blocks, x, y, bw, bh - q - cap - (q ? u * 0.03 : 0), u, p.ink, p.a[0], sc);
    if (!qr) return;
    const x0 = x + (bw - q) / 2;
    const y0 = y + bh - q - cap;
    const n = qr.size;
    const pad = q * 0.1;
    // Always dark on white, so every phone can read it.
    g.fillStyle = "#ffffff";
    g.beginPath();
    g.roundRect(x0, y0, q, q, q * 0.06);
    g.fill();
    g.fillStyle = luma(p.ink) < 0.4 ? p.ink : "#111111";
    const c = (q - 2 * pad) / n;
    for (let r = 0; r < n; r++) for (let i = 0; i < n; i++) if (qr.data[r * n + i]) g.fillRect(x0 + pad + i * c, y0 + pad + r * c, c * 1.03, c * 1.03);
    stack(g, [{ text: l.scan, size: 0.03, font: fb, lh: 1.2, gap: 0 }], x, y0 + q, bw, cap, u, p.ink, p.a[0], 1);
  };

  if (pic && d.shape === "full") {
    drawPhoto(g, pic, d, 0, 0, w, h, "full");
    const top = h * 0.3;
    const f = g.createLinearGradient(0, top, 0, h);
    f.addColorStop(0, `${p.bg}00`);
    f.addColorStop(0.22, `${p.bg}d9`);
    f.addColorStop(1, `${p.bg}f5`);
    g.fillStyle = f;
    g.fillRect(0, top, w, h - top);
    words(m, top + h * 0.15, w - 2 * m, h * 0.55 - edge);
  } else if (d.layout === "plate") {
    drawPattern(g, d.art, { x: 0, y: 0, w, h }, p, d.seed);
    const x = w * 0.1;
    const y = Math.max(h * 0.09, edge);
    const pw = w - 2 * x;
    const ph = h - 2 * y;
    g.fillStyle = p.bg;
    g.beginPath();
    g.roundRect(x, y, pw, ph, u * 0.04);
    g.fill();
    g.strokeStyle = p.a[0];
    g.lineWidth = u * 0.006;
    g.beginPath();
    g.roundRect(x + u * 0.02, y + u * 0.02, pw - u * 0.04, ph - u * 0.04, u * 0.028);
    g.stroke();
    const up = pic ? ph * 0.32 : 0;
    if (pic) drawPicture(g, d, p, u, pic, x + u * 0.03, y + u * 0.04, pw - u * 0.06, up);
    words(x + u * 0.06, y + up + u * 0.055, pw - u * 0.12, ph - up - u * 0.11);
  } else {
    const framed = d.layout === "frame";
    const f = framed ? w * 0.07 : 0;
    if (framed) {
      g.strokeStyle = p.a[0];
      g.lineWidth = u * 0.012;
      g.strokeRect(w * 0.045, w * 0.045, w * 0.91, h - w * 0.09);
      g.strokeStyle = p.a[1];
      g.lineWidth = u * 0.004;
      g.strokeRect(w * 0.066, w * 0.066, w * 0.868, h - w * 0.132);
    }
    if (d.layout === "simple" || (d.art === "none" && !pic)) {
      const s = d.art === "none" && !pic ? 0 : u * (pic ? 0.34 : 0.14);
      const y = edge + f;
      if (pic) drawPicture(g, d, p, u, pic, (w - s * 1.2) / 2, y, s * 1.2, s * 1.1);
      else if (s) drawMotif(g, d.art, w / 2, y + s / 2, s / 1.8, p);
      words(m + f * 0.6, y + s * 1.1, w - 2 * m - f * 1.2, h - y * 2 - s * 1.1);
    } else {
      // Square invitations have little height: the picture gives way to the words.
      const ah = h * (h / w < 1.15 ? 0.3 : 0.36);
      drawPicture(g, d, p, u, pic, f, f + (h / w > 1.6 ? h * 0.03 : 0), w - 2 * f, ah);
      const y = f + ah + (h / w > 1.6 ? h * 0.045 : h * 0.01);
      words(m + f * 0.6, y, w - 2 * m - f * 1.2, h - y - edge - f * 0.6);
    }
  }
  g.restore();
}

export const guests = nameList;
