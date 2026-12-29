"use client";
import { useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowUp, Bluesky, ChevronDown, Globe, Heart, Linkedin, MessageCircle, MessageSquare, MoreHorizontal, Plus, Repeat, Send, Share, ThumbsUp, Threads, Trash2, XLogo, BarChart, Bookmark } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { NumberField } from "@/components/ui/NumberField";
import { cn } from "@/lib/utils";
import { Check, Controls, Field, fmt, type ToolProps, MoreOptions } from "./kit";
import { CanvasView, ImagePick, LSeg, PngActions, canvasBlob, iconImages, Swatches, gradCss } from "./_creator/ui";
import { GRADS, SANS, avatar, canvas, compact, cover, gradient, rr, slugify, wrap } from "./_creator/draw";
import { isRtl, moveItem, safeScale, textRuns, threadLinks } from "./_creator/replies";

type Platform = "x" | "linkedin" | "bluesky" | "threads";
type Mode = "light" | "dark";
type Pal = { bg: string; fg: string; sub: string; line: string; accent: string; brand: string };
const PAL: Record<Platform, Record<Mode, Pal>> = {
  x: { light: { bg: "#ffffff", fg: "#0f1419", sub: "#536471", line: "#eff3f4", accent: "#1d9bf0", brand: "#0f1419" }, dark: { bg: "#000000", fg: "#e7e9ea", sub: "#71767b", line: "#2f3336", accent: "#1d9bf0", brand: "#e7e9ea" } },
  linkedin: { light: { bg: "#ffffff", fg: "#191919", sub: "#666666", line: "#e8e8e8", accent: "#0a66c2", brand: "#0a66c2" }, dark: { bg: "#1b1f23", fg: "#e9e9e9", sub: "#a0a0a0", line: "#38434f", accent: "#71b7fb", brand: "#71b7fb" } },
  bluesky: { light: { bg: "#ffffff", fg: "#0b0f14", sub: "#6f869f", line: "#e0e6ed", accent: "#1185fe", brand: "#1185fe" }, dark: { bg: "#161e27", fg: "#f1f3f5", sub: "#8d9fb4", line: "#2e4052", accent: "#208bfe", brand: "#208bfe" } },
  threads: { light: { bg: "#ffffff", fg: "#000000", sub: "#999999", line: "#e5e5e5", accent: "#0095f6", brand: "#000000" }, dark: { bg: "#101010", fg: "#f3f5f7", sub: "#777777", line: "#333333", accent: "#0095f6", brand: "#f3f5f7" } },
};

/** The line that joins the avatars of connected replies (LinkedIn indents them instead). */
const THREAD_LINE: Record<Exclude<Platform, "linkedin">, Record<Mode, string>> = {
  x: { light: "#cfd9de", dark: "#333639" },
  bluesky: { light: "#d0d9e3", dark: "#2e4052" },
  threads: { light: "#dbdbdb", dark: "#3a3a3a" },
};

type Reply = {
  id: number;
  name: string;
  handle: string;
  headline: string;
  verified: boolean;
  text: string;
  time: string;
  likes: number;
  avatar: HTMLImageElement | null;
  /** Answers the reply above it (ignored on the first reply). */
  nested: boolean;
};
const MAX_REPLIES = 20;
/** Sample people for new replies; names and texts come from the messages (reply1Name, ...). */
const SAMPLES = [
  { handle: "devonships", verified: true, likes: 46 },
  { handle: "priyacodes", verified: false, likes: 12 },
  { handle: "leomartins", verified: false, likes: 8 },
];

type Post = {
  platform: Platform;
  mode: Mode;
  name: string;
  handle: string;
  headline: string;
  verified: boolean;
  text: string;
  time: string;
  replies: number;
  reposts: number;
  likes: number;
  views: number;
  avatar: HTMLImageElement | null;
  image: HTMLImageElement | null;
  bg: string;
  width: number;
  thread: Reply[];
};
type Icons = Record<string, Record<string, HTMLImageElement>>;
type Op = (ctx: CanvasRenderingContext2D) => void;

function ellipsize(ctx: CanvasRenderingContext2D, s: string, w: number) {
  if (ctx.measureText(s).width <= w) return s;
  const ch = Array.from(s);
  while (ch.length && ctx.measureText(ch.join("") + "…").width > w) ch.pop();
  return ch.join("") + "…";
}

function badge(ctx: CanvasRenderingContext2D, x: number, cy: number, d: number, color: string) {
  ctx.beginPath();
  ctx.arc(x + d / 2, cy, d / 2, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(x + d * 0.28, cy);
  ctx.lineTo(x + d * 0.45, cy + d * 0.17);
  ctx.lineTo(x + d * 0.74, cy - d * 0.16);
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = d * 0.13;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.stroke();
}

/** Draw text lines, colouring #tags, @mentions and links. */
function richLines(ctx: CanvasRenderingContext2D, lines: string[], x: number, y: number, lh: number, fg: string, accent: string) {
  lines.forEach((line, i) => {
    let cx = x;
    for (const part of line.split(/(\s+)/)) {
      if (!part) continue;
      ctx.fillStyle = /^([#@][\p{L}\p{N}_]|https?:\/\/|www\.)/u.test(part) ? accent : fg;
      ctx.fillText(part, cx, y + i * lh);
      cx += ctx.measureText(part).width;
    }
  });
}

type Line = { text: string; rtl: boolean };

/** Wrap a reply; each paragraph gets its own direction, like dir="auto" in the text box. */
function replyLines(ctx: CanvasRenderingContext2D, text: string, w: number): Line[] {
  const s = text.normalize("NFC").replace(/\s+$/, "");
  if (!s) return [];
  return s.split("\n").flatMap((para) => {
    const rtl = isRtl(para);
    return wrap(ctx, para, w).map((line) => ({ text: line, rtl }));
  });
}

/** Draw reply lines with coloured #tags, @mentions and links; right-to-left lines start at the right edge. */
function drawReplyLines(ctx: CanvasRenderingContext2D, lines: Line[], x: number, w: number, y: number, lh: number, fg: string, accent: string) {
  ctx.textAlign = "left";
  lines.forEach((line, i) => {
    let cx = line.rtl ? x + w : x;
    for (const run of textRuns(line.text)) {
      ctx.direction = (run.accent ? isRtl(run.text) : line.rtl) ? "rtl" : "ltr";
      const rw = ctx.measureText(run.text).width;
      if (line.rtl) cx -= rw;
      ctx.fillStyle = run.accent ? accent : fg;
      ctx.fillText(run.text, cx, y + i * lh);
      if (!line.rtl) cx += rw;
    }
  });
}

function render(p: Post, icons: Icons, t: Record<string, string>, scale: number) {
  const pal = PAL[p.platform][p.mode];
  const ic = (k: string, col: "sub" | "fg" | "brand" | "accent") => icons[pal[col]]?.[k];
  const W = p.width;
  const pad = p.platform === "linkedin" ? 16 : 18;
  const ops: Op[] = [];
  const meas = canvas(1, 1).ctx;
  let y = pad;
  const inner = W - pad * 2;
  const font = (w: number, s: number) => `${w} ${s}px ${SANS}`;
  const drawIcon = (ctx: CanvasRenderingContext2D, img: HTMLImageElement | undefined, x: number, y0: number, s: number) => img && ctx.drawImage(img, x, y0, s, s);

  // Header: avatar + name block, brand mark at the end.
  const av = p.platform === "threads" ? 40 : p.platform === "bluesky" ? 44 : 48;
  const nameX = pad + av + 12;
  const brandS = 20;
  const nameMax = W - nameX - pad - brandS - 12;
  const nameSize = p.platform === "linkedin" ? 14 : 15;
  const hy = y;
  ops.push((ctx) => {
    const y = hy;
    avatar(ctx, p.avatar, p.name, pad, y, av, pal.accent);
    drawIcon(ctx, ic(p.platform, "brand"), W - pad - brandS, y + 2, brandS);
    ctx.textBaseline = "alphabetic";
    ctx.font = font(700, nameSize);
    const nm = ellipsize(ctx, p.name || " ", nameMax - (p.verified ? 22 : 0));
    const compactRow = p.platform === "bluesky" || p.platform === "threads";
    const ny = compactRow ? y + av / 2 - (p.platform === "bluesky" ? 2 : 0) : y + (p.platform === "linkedin" ? 16 : 20);
    ctx.fillStyle = pal.fg;
    ctx.fillText(nm, nameX, ny);
    let nx = nameX + ctx.measureText(nm).width + 4;
    if (p.verified) {
      badge(ctx, nx, ny - nameSize * 0.36, 16, p.platform === "linkedin" ? pal.sub : pal.accent);
      nx += 20;
    }
    ctx.font = font(400, p.platform === "linkedin" ? 12 : 15);
    ctx.fillStyle = pal.sub;
    const handle = p.handle.replace(/^@/, "");
    if (p.platform === "x") ctx.fillText(ellipsize(ctx, "@" + handle, nameMax), nameX, ny + 22);
    else if (p.platform === "bluesky") {
      ctx.fillText(ellipsize(ctx, "@" + handle + (handle.includes(".") ? "" : ".bsky.social"), nameMax), nameX, ny + 20);
    } else if (p.platform === "threads") {
      ctx.textAlign = "right";
      ctx.fillText(p.time, W - pad - brandS - 12, ny);
      ctx.textAlign = "left";
    } else {
      ctx.fillText(ellipsize(ctx, p.headline, nameMax), nameX, ny + 18);
      const tl = p.time + " · ";
      ctx.fillText(tl, nameX, ny + 35);
      drawIcon(ctx, ic("globe", "sub"), nameX + ctx.measureText(tl).width, ny + 25, 12);
    }
  });
  y += av + (p.platform === "x" ? 12 : 10);
  if (p.platform === "bluesky") y -= 8;

  // Body text.
  const indent = p.platform === "bluesky" || p.platform === "threads" ? nameX : pad;
  const textW = W - indent - pad;
  const ts = p.platform === "x" ? 17 : p.platform === "linkedin" ? 14 : 15;
  const lh = Math.round(ts * (p.platform === "linkedin" ? 1.45 : 1.35));
  meas.font = font(400, ts);
  const lines = p.text.trim() ? wrap(meas, p.text.replace(/\s+$/, ""), textW) : [];
  if (p.platform === "threads") y = pad + 24;
  if (lines.length) {
    const ty = y;
    ops.push((ctx) => {
      ctx.font = font(400, ts);
      ctx.textBaseline = "top";
      richLines(ctx, lines, indent, ty + (lh - ts) / 2, lh, pal.fg, pal.accent);
    });
    y += lines.length * lh + 12;
  }

  // Attached image.
  if (p.image) {
    const bleed = p.platform === "linkedin";
    const ix = bleed ? 0 : indent;
    const iw = bleed ? W : W - indent - pad;
    const nat = p.image.naturalHeight / p.image.naturalWidth || 0.5625;
    const ih = Math.round(iw * Math.min(1.25, Math.max(0.4, nat)));
    const iy = y;
    const img = p.image;
    ops.push((ctx) => {
      ctx.save();
      rr(ctx, ix, iy, iw, ih, bleed ? 0 : 14);
      ctx.clip();
      cover(ctx, img, ix, iy, iw, ih);
      ctx.restore();
      if (!bleed) {
        rr(ctx, ix + 0.5, iy + 0.5, iw - 1, ih - 1, 14);
        ctx.strokeStyle = pal.line;
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    });
    y += ih + 12;
  }

  // Footer.
  const rule = (yy: number, x0 = pad, x1 = W - pad) =>
    ops.push((ctx) => {
      ctx.fillStyle = pal.line;
      ctx.fillRect(x0, yy, x1 - x0, 1);
    });
  const metricRow = (yy: number, x0: number, x1: number, items: { k: string; n?: number; label?: string }[], iconS = 18, color: "sub" = "sub") => {
    const step = (x1 - x0) / items.length;
    ops.push((ctx) => {
      ctx.font = font(p.platform === "linkedin" ? 600 : 400, 13);
      ctx.textBaseline = "middle";
      items.forEach((it, i) => {
        const x = x0 + step * i;
        drawIcon(ctx, ic(it.k, color), x, yy - iconS / 2, iconS);
        const s = it.label ?? (it.n != null && it.n > 0 ? compact(it.n) : "");
        if (s) {
          ctx.fillStyle = pal.sub;
          ctx.fillText(s, x + iconS + 6, yy + 1);
        }
      });
    });
  };

  if (p.platform === "x") {
    const ty = y + 4;
    ops.push((ctx) => {
      ctx.font = font(400, 15);
      ctx.textBaseline = "top";
      ctx.fillStyle = pal.sub;
      const a = p.time + " · ";
      ctx.fillText(a, pad, ty);
      let x = pad + ctx.measureText(a).width;
      if (p.views > 0) {
        ctx.font = font(700, 15);
        ctx.fillStyle = pal.fg;
        const v = compact(p.views);
        ctx.fillText(v, x, ty);
        x += ctx.measureText(v + " ").width;
        ctx.font = font(400, 15);
        ctx.fillStyle = pal.sub;
        ctx.fillText(t.views, x, ty);
      }
    });
    y += 32;
    rule(y);
    y += 26;
    metricRow(y, pad, W - pad, [{ k: "msg", n: p.replies }, { k: "repeat", n: p.reposts }, { k: "heart", n: p.likes }, { k: "bookmark" }, { k: "share" }], 19);
    y += 26;
  } else if (p.platform === "linkedin") {
    const ry = y + 8;
    ops.push((ctx) => {
      ctx.textBaseline = "middle";
      if (p.likes > 0) {
        ctx.beginPath();
        ctx.arc(pad + 8, ry, 9, 0, Math.PI * 2);
        ctx.fillStyle = "#378fe9";
        ctx.fill();
        drawIcon(ctx, icons["#ffffff"]?.thumb, pad + 2, ry - 6, 12);
        ctx.font = font(400, 12);
        ctx.fillStyle = pal.sub;
        ctx.fillText(compact(p.likes), pad + 22, ry + 1);
      }
      const r = [p.replies > 0 ? fmt(t.liComments, { n: compact(p.replies) }) : "", p.reposts > 0 ? fmt(t.liReposts, { n: compact(p.reposts) }) : ""].filter(Boolean).join(" · ");
      ctx.font = font(400, 12);
      ctx.textAlign = "right";
      ctx.fillStyle = pal.sub;
      ctx.fillText(r, W - pad, ry + 1);
      ctx.textAlign = "left";
    });
    y += 22;
    rule(y);
    y += 24;
    metricRow(y, pad, W - pad, [{ k: "thumb", label: t.liLike }, { k: "comment", label: t.liComment }, { k: "repeat", label: t.liRepost }, { k: "send", label: t.liSend }], 18);
    y += 22;
  } else if (p.platform === "bluesky") {
    y += 6;
    metricRow(y, indent, W - pad, [{ k: "msg", n: p.replies }, { k: "repeat", n: p.reposts }, { k: "heart", n: p.likes }, { k: "more" }], 18);
    y += 18;
  } else {
    y += 8;
    metricRow(y, indent, Math.min(W - pad, indent + 300), [{ k: "heart", n: p.likes }, { k: "msg", n: p.replies }, { k: "repeat", n: p.reposts }, { k: "send" }], 19);
    y += 18;
  }

  // Replies. X, Bluesky and Threads join connected replies with a line between the avatars; LinkedIn indents them.
  const li = p.platform === "linkedin";
  const links = threadLinks(p.thread.map((r) => r.nested));
  let lineFrom = 0;
  p.thread.forEach((r, i) => {
    const { up, down } = links[i];
    if (!li && !up) {
      if (i === 0) y += 2;
      rule(y, 0, W);
      y += 13;
    } else if (i > 0) y += li ? 16 : 14;
    else y += 8;
    const top = y;
    const rav = li ? (up ? 24 : 32) : p.platform === "x" ? 40 : av;
    const ax = li && up ? pad + 40 : pad;
    const tx = ax + rav + (li ? 8 : 12);
    const rowW = W - pad - tx;
    const headline = li ? r.headline.trim() : "";
    const rs = li ? 14 : 15;
    const rlh = Math.round(rs * (li ? 1.45 : 1.35));
    const ny = top + (li ? 12 : 14);
    const time = r.time.trim();
    let handle = r.handle.trim().replace(/^@/, "");
    if (handle) handle = "@" + handle + (p.platform === "bluesky" && !handle.includes(".") ? ".bsky.social" : "");
    if (li || p.platform === "threads") handle = "";

    if (!li && up) {
      const from = lineFrom;
      ops.push((ctx) => {
        ctx.fillStyle = THREAD_LINE[p.platform as keyof typeof THREAD_LINE][p.mode];
        ctx.fillRect(ax + rav / 2 - 1, from, 2, top - 4 - from);
      });
    }
    if (down) lineFrom = top + rav + 4;

    ops.push((ctx) => {
      ctx.direction = "ltr";
      ctx.textBaseline = "alphabetic";
      avatar(ctx, r.avatar, r.name, ax, top, rav, pal.accent);
      // The time always fits; the name and then the handle shorten to make room for it.
      const small = font(400, li ? 12 : 15);
      ctx.font = small;
      const tm = ellipsize(ctx, time, rowW * 0.45);
      const tail = (handle && tm ? " · " : "") + tm;
      const tailW = ctx.measureText(tail).width;
      const handleW = handle ? ctx.measureText(handle).width : 0;
      const room = rowW - tailW - (r.verified ? 20 : 0) - 6;
      ctx.font = font(700, rs);
      const nm = ellipsize(ctx, r.name.trim(), handle ? Math.max(room - handleW, room * 0.6) : room);
      const nmW = ctx.measureText(nm).width;
      ctx.fillStyle = pal.fg;
      ctx.fillText(nm, tx, ny);
      let x = tx + nmW;
      if (r.verified) {
        badge(ctx, x + (nm ? 4 : 0), ny - rs * 0.36, 16, li ? pal.sub : pal.accent);
        x += 20;
      }
      if (x > tx) x += 6;
      ctx.font = small;
      ctx.fillStyle = pal.sub;
      if (li) {
        ctx.fillText(tm, W - pad - tailW, ny);
        if (headline) ctx.fillText(ellipsize(ctx, headline, rowW), tx, ny + 17);
      } else ctx.fillText((handle ? ellipsize(ctx, handle, room - nmW) : "") + tail, x, ny);
    });
    y = ny + (headline ? 24 : 7);

    meas.font = font(400, rs);
    const body = replyLines(meas, r.text, rowW);
    if (body.length) {
      const ty = y;
      ops.push((ctx) => {
        ctx.font = font(400, rs);
        ctx.textBaseline = "top";
        drawReplyLines(ctx, body, tx, rowW, ty + (rlh - rs) / 2, rlh, pal.fg, pal.accent);
      });
      y += body.length * rlh;
    }

    if (li) {
      const cy = y + 14;
      ops.push((ctx) => {
        ctx.textBaseline = "middle";
        ctx.font = font(600, 12);
        ctx.fillStyle = pal.sub;
        let x = tx;
        const put = (s: string) => {
          ctx.fillText(s, x, cy + 1);
          x += ctx.measureText(s).width;
        };
        put(t.liLike);
        if (r.likes > 0) {
          put(" · ");
          ctx.beginPath();
          ctx.arc(x + 7, cy, 7, 0, Math.PI * 2);
          ctx.fillStyle = "#378fe9";
          ctx.fill();
          drawIcon(ctx, icons["#ffffff"]?.thumb, x + 2.5, cy - 4.5, 9);
          x += 18;
          ctx.fillStyle = pal.sub;
          put(compact(r.likes));
        }
        x += 10;
        ctx.fillStyle = pal.line;
        ctx.fillRect(x, cy - 6, 1, 12);
        x += 11;
        ctx.fillStyle = pal.sub;
        put(t.liReply);
      });
      y = cy + 8;
    } else {
      const cy = y + 17;
      const like = { k: "heart", n: r.likes };
      if (p.platform === "x") metricRow(cy, tx, W - pad, [{ k: "msg" }, { k: "repeat" }, like, { k: "bookmark" }, { k: "share" }], 17);
      else if (p.platform === "bluesky") metricRow(cy, tx, W - pad, [{ k: "msg" }, { k: "repeat" }, like, { k: "more" }], 17);
      else metricRow(cy, tx, Math.min(W - pad, tx + 300), [like, { k: "msg" }, { k: "repeat" }, { k: "send" }], 18);
      y = cy + 12;
    }
    y = Math.max(y, top + rav);
    // Room before the line that separates it from the next reply.
    if (!li && !down && i < p.thread.length - 1) y += 10;
  });
  const H = y + pad;

  const margin = GRADS[p.bg] ? 56 : 0;
  if (p.thread.length) scale = safeScale(W + margin * 2, H + margin * 2, scale);
  const { cv, ctx } = canvas(W + margin * 2, H + margin * 2, scale);
  const g = GRADS[p.bg];
  if (g) {
    ctx.fillStyle = gradient(ctx, W + margin * 2, H + margin * 2, g[0], g[1]);
    ctx.fillRect(0, 0, W + margin * 2, H + margin * 2);
  }
  ctx.translate(margin, margin);
  ctx.save();
  if (margin) {
    ctx.shadowColor = "rgba(0,0,0,0.25)";
    ctx.shadowBlur = 40;
    ctx.shadowOffsetY = 16;
  }
  rr(ctx, 0, 0, W, H, margin ? 16 : 0);
  ctx.fillStyle = pal.bg;
  ctx.fill();
  ctx.restore();
  if (margin) {
    ctx.save();
    rr(ctx, 0, 0, W, H, 16);
    ctx.clip();
  }
  ops.forEach((op) => {
    ctx.save();
    op(ctx);
    ctx.restore();
  });
  if (margin) ctx.restore();
  return cv;
}

/** The "Replies below the post" panel: a list of folding cards, one open at a time. */
function ReplyEditor({ list, onChange, platform, t, c }: { list: Reply[]; onChange: (f: (l: Reply[]) => Reply[]) => void; platform: Platform } & ToolProps) {
  const [open, setOpen] = useState<number | null>(null);
  const nextId = useRef(1);
  const addBtn = useRef<HTMLButtonElement>(null);
  const upd = (id: number, v: Partial<Reply>) => onChange((l) => l.map((r) => (r.id === id ? { ...r, ...v } : r)));
  const full = list.length >= MAX_REPLIES;
  const add = () => {
    const id = nextId.current++;
    const n = (id - 1) % SAMPLES.length;
    const s = `reply${n + 1}`;
    onChange((l) => [...l, { ...SAMPLES[n], id, name: t[s + "Name"], headline: t[s + "Headline"], text: t[s + "Text"], time: t[s + "Time"], avatar: null, nested: false }]);
    setOpen(id);
  };
  return (
    <div className="panel space-y-3">
      <div>
        <h2 className="text-sm font-medium text-text-primary">{t.threadTitle}</h2>
        <p className="mt-1 text-xs text-text-tertiary">{t.threadHint}</p>
      </div>
      {list.map((r, i) => {
        const on = open === r.id;
        const title = fmt(t.replyN, { n: i + 1 });
        return (
          <div key={r.id} role="group" aria-label={title} className="rounded-xl border border-border">
            <div className="flex items-center gap-0.5 p-1.5">
              <button
                type="button"
                aria-expanded={on}
                onClick={() => setOpen(on ? null : r.id)}
                className="flex min-h-8 min-w-0 flex-1 items-center gap-1.5 rounded-lg px-1.5 text-start focus-visible:shadow-focus focus-visible:outline-none touch:min-h-11"
              >
                <ChevronDown size={15} aria-hidden="true" className={cn("shrink-0 text-text-tertiary transition-transform duration-200", on && "rotate-180")} />
                <span className="min-w-0">
                  <span className="block text-sm font-medium text-text-primary">{title}</span>
                  {r.name.trim() && (
                    <span className="block truncate text-xs text-text-tertiary" dir="auto">
                      {r.name}
                    </span>
                  )}
                </span>
              </button>
              <IconButton label={c.moveUp} size="sm" disabled={i === 0} onClick={() => onChange((l) => moveItem(l, i, -1))}>
                <ArrowUp size={15} aria-hidden="true" />
              </IconButton>
              <IconButton label={c.moveDown} size="sm" disabled={i === list.length - 1} onClick={() => onChange((l) => moveItem(l, i, 1))}>
                <ArrowDown size={15} aria-hidden="true" />
              </IconButton>
              <IconButton
                label={c.remove}
                size="sm"
                variant="danger"
                onClick={() => {
                  onChange((l) => l.filter((x) => x.id !== r.id));
                  // The button is about to go: keep keyboard focus in the panel.
                  requestAnimationFrame(() => addBtn.current?.focus({ preventScroll: true }));
                }}
              >
                <Trash2 size={15} aria-hidden="true" />
              </IconButton>
            </div>
            {on && (
              <div className="space-y-3 border-t border-border p-3">
                {i > 0 && <Check label={t.replyNested} v={r.nested} set={(v) => upd(r.id, { nested: v })} />}
                <ImagePick label={t.avatar} img={r.avatar} onPick={(img) => upd(r.id, { avatar: img })} onClear={() => upd(r.id, { avatar: null })} change={t.upload} remove={c.remove} error={t.badImage} round />
                <Input label={t.name} value={r.name} onChange={(e) => upd(r.id, { name: e.target.value })} dir="auto" />
                {/* Threads shows no handle beside the name, so there is nothing to fill in. */}
                {platform === "linkedin" ? (
                  <Input label={t.headline} value={r.headline} onChange={(e) => upd(r.id, { headline: e.target.value })} dir="auto" />
                ) : platform === "threads" ? null : (
                  <Input label={t.handle} value={r.handle} onChange={(e) => upd(r.id, { handle: e.target.value })} dir="ltr" />
                )}
                <Check label={t.verified} v={r.verified} set={(v) => upd(r.id, { verified: v })} />
                <Field label={t.replyText} htmlFor={`spm-reply-${r.id}`} hint={fmt(t.chars, { n: Array.from(r.text).length })}>
                  <textarea id={`spm-reply-${r.id}`} className="field min-h-24 resize-y" dir="auto" value={r.text} onChange={(e) => upd(r.id, { text: e.target.value })} />
                </Field>
                <div className="grid grid-cols-2 gap-3">
                  <Input label={t.time} value={r.time} onChange={(e) => upd(r.id, { time: e.target.value })} dir="auto" />
                  <NumberField label={t.likes} value={r.likes} onChange={(v) => upd(r.id, { likes: v ?? 0 })} min={0} />
                </div>
              </div>
            )}
          </div>
        );
      })}
      <Button ref={addBtn} type="button" variant="secondary" className="w-full gap-1.5" disabled={full} onClick={add}>
        <Plus size={15} aria-hidden="true" />
        {t.addReply}
      </Button>
      {full && <p className="text-xs text-text-tertiary">{fmt(t.replyMax, { n: MAX_REPLIES })}</p>}
    </div>
  );
}

export default function SocialPostMockup({ t, c }: ToolProps) {
  const [p, setP] = useState<Post>(() => ({
    platform: "x",
    mode: "light",
    name: t.sampleName,
    handle: "mayabuilds",
    headline: t.sampleHeadline,
    verified: true,
    text: t.sampleText,
    time: t.sampleTime,
    replies: 128,
    reposts: 342,
    likes: 2870,
    views: 184000,
    avatar: null,
    image: null,
    bg: "violet",
    width: 560,
    thread: [],
  }));
  const set = <K extends keyof Post>(k: K, v: Post[K]) => setP((o) => ({ ...o, [k]: v }));
  const [icons, setIcons] = useState<Icons>({});
  const sprites = useRef<HTMLDivElement>(null);
  const pal = PAL[p.platform][p.mode];

  useEffect(() => {
    let live = true;
    const cols = [pal.sub, pal.fg, pal.brand, pal.accent, "#ffffff"];
    Promise.all(cols.map((col) => iconImages(sprites.current, col))).then((sets) => {
      if (!live) return;
      const m: Icons = {};
      cols.forEach((col, i) => (m[col] = sets[i]));
      setIcons(m);
    });
    return () => {
      live = false;
    };
  }, [pal.sub, pal.fg, pal.brand, pal.accent]);

  const fileName = `${p.platform}-post-${slugify(p.handle, "post")}.png`;
  const plat = [
    { value: "x" as const, label: "X" },
    { value: "linkedin" as const, label: "LinkedIn" },
    { value: "bluesky" as const, label: "Bluesky" },
    { value: "threads" as const, label: "Threads" },
  ];
  return (
    <div className="space-y-4">
      <div ref={sprites} hidden aria-hidden="true">
        <XLogo data-k="x" />
        <Linkedin data-k="linkedin" />
        <Bluesky data-k="bluesky" />
        <Threads data-k="threads" />
        <Heart data-k="heart" strokeWidth={1.8} />
        <MessageCircle data-k="msg" strokeWidth={1.8} />
        <MessageSquare data-k="comment" strokeWidth={1.8} />
        <Repeat data-k="repeat" strokeWidth={1.8} />
        <Share data-k="share" strokeWidth={1.8} />
        <Bookmark data-k="bookmark" strokeWidth={1.8} />
        <BarChart data-k="bar" strokeWidth={1.8} />
        <ThumbsUp data-k="thumb" strokeWidth={1.8} />
        <Send data-k="send" strokeWidth={1.8} />
        <MoreHorizontal data-k="more" strokeWidth={1.8} />
        <Globe data-k="globe" strokeWidth={2} />
      </div>
      <Controls>
        <LSeg label={t.platform} value={p.platform} options={plat} onChange={(v) => set("platform", v)} />
        <LSeg
          label={t.appearance}
          value={p.mode}
          options={[
            { value: "light", label: t.light },
            { value: "dark", label: t.dark },
          ]}
          onChange={(v) => set("mode", v)}
        />
        <Swatches label={t.background} value={p.bg} onChange={(v) => set("bg", v)} options={Object.keys(GRADS).map((k) => ({ value: k, label: t["bg_" + k] ?? k, css: gradCss(GRADS[k]) }))} />
      </Controls>
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="min-w-0 space-y-3 lg:sticky lg:top-20">
          <CanvasView label={t.previewAlt} deps={[p, icons, t]} draw={() => render(p, icons, t, Math.min(2, window.devicePixelRatio || 1))} checker={p.bg === "none"} tall={p.thread.length > 0} />
          <PngActions make={() => canvasBlob(render(p, icons, t, 2))} filename={fileName} t={t} c={c} />
        </div>
        <div className="space-y-4">
          <div className="panel space-y-3">
            <ImagePick label={t.avatar} img={p.avatar} onPick={(i) => set("avatar", i)} onClear={() => set("avatar", null)} change={t.upload} remove={c.remove} error={t.badImage} round />
            <Input label={t.name} value={p.name} onChange={(e) => set("name", e.target.value)} dir="auto" />
            {p.platform === "linkedin" ? (
              <Input label={t.headline} value={p.headline} onChange={(e) => set("headline", e.target.value)} dir="auto" />
            ) : (
              <Input label={t.handle} value={p.handle} onChange={(e) => set("handle", e.target.value)} dir="ltr" />
            )}
            <Check label={t.verified} v={p.verified} set={(v) => set("verified", v)} />
          </div>
          <div className="panel space-y-3">
            <Field label={t.text} htmlFor="spm-text" hint={fmt(t.chars, { n: Array.from(p.text).length })}>
              <textarea id="spm-text" className="field min-h-40 resize-y" dir="auto" value={p.text} onChange={(e) => set("text", e.target.value)} />
            </Field>
            <ImagePick label={t.image} img={p.image} onPick={(i) => set("image", i)} onClear={() => set("image", null)} change={t.upload} remove={c.remove} error={t.badImage} />
            <Input label={t.time} value={p.time} onChange={(e) => set("time", e.target.value)} dir="auto" />
          </div>
          <div className="panel space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <NumberField label={t.replies} value={p.replies} onChange={(v) => set("replies", v ?? 0)} min={0} />
              <NumberField label={t.reposts} value={p.reposts} onChange={(v) => set("reposts", v ?? 0)} min={0} />
              <NumberField label={t.likes} value={p.likes} onChange={(v) => set("likes", v ?? 0)} min={0} />
              {p.platform === "x" && <NumberField label={t.viewsLabel} value={p.views} onChange={(v) => set("views", v ?? 0)} min={0} />}
            </div>
            <MoreOptions c={c}>
              <div className="w-full space-y-3"><NumberField label={t.cardWidth} value={p.width} onChange={(v) => set("width", v ?? 560)} min={360} max={900} step={10} suffix="px" /></div>
            </MoreOptions>
          </div>
          <ReplyEditor list={p.thread} onChange={(f) => setP((o) => ({ ...o, thread: f(o.thread) }))} platform={p.platform} t={t} c={c} />
        </div>
      </div>
    </div>
  );
}
