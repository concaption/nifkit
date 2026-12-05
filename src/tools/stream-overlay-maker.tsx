"use client";
import { useMemo, useState } from "react";
import { Code } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Controls, download, fmt, type ToolProps, MoreOptions } from "./kit";
import { CanvasView, ColorPick, LSeg, PngActions, Sl, canvasBlob } from "./_creator/ui";
import { SANS, canvas, gradient, isLight, rr, slugify } from "./_creator/draw";
import { decorate } from "./_creator/card";

const W = 1920, H = 1080;
type Kind = "lower" | "starting" | "brb" | "tag";
type Style = "bar" | "glass" | "minimal";
type Pos = "start" | "center" | "end";
type Scene = { a: string; b: string };
const SCENES: Record<string, Scene> = {
  night: { a: "#0b1020", b: "#312e81" },
  ember: { a: "#1c1917", b: "#9a3412" },
  ocean: { a: "#042f2e", b: "#0e7490" },
  grape: { a: "#1e1b4b", b: "#7e22ce" },
  mono: { a: "#0a0a0a", b: "#27272a" },
};
type Texts = Record<Kind, { title: string; sub: string }>;
type O = { kind: Kind; texts: Texts; accent: string; style: Style; pos: Pos; scene: string; handle: string; minutes: number; scale: number; anim: "none" | "fade" | "slide" };

/** Draws the overlay. Returns the canvas and, for countdown screens, the timer box (for the HTML export). */
function render(o: O, withTimer = true) {
  const { cv, ctx } = canvas(W, H);
  const tx = o.texts[o.kind];
  const s = o.scale;
  const onAccent = isLight(o.accent) ? "#111111" : "#ffffff";
  let timer: { x: number; y: number; size: number; color: string } | null = null;
  const M = 72;
  if (o.kind === "lower") {
    ctx.font = `800 ${64 * s}px ${SANS}`;
    const nw = ctx.measureText(tx.title).width;
    ctx.font = `500 ${36 * s}px ${SANS}`;
    const sw = ctx.measureText(tx.sub).width;
    const w = Math.max(nw, sw) + 80 * s;
    const x = o.pos === "start" ? M : o.pos === "end" ? W - M - w : (W - w) / 2;
    const y = H - M - 190 * s;
    if (o.style === "bar") {
      ctx.fillStyle = "#0f172a";
      ctx.fillRect(x, y, nw + 80 * s, 100 * s);
      ctx.fillStyle = o.accent;
      ctx.fillRect(x, y, 12 * s, 100 * s);
      ctx.fillStyle = "#ffffff";
      ctx.font = `800 ${64 * s}px ${SANS}`;
      ctx.textBaseline = "middle";
      ctx.fillText(tx.title, x + 44 * s, y + 52 * s);
      if (tx.sub) {
        ctx.fillStyle = o.accent;
        ctx.fillRect(x, y + 100 * s, sw + 80 * s, 64 * s);
        ctx.fillStyle = onAccent;
        ctx.font = `600 ${36 * s}px ${SANS}`;
        ctx.fillText(tx.sub, x + 44 * s, y + 134 * s);
      }
    } else if (o.style === "glass") {
      const h = (tx.sub ? 170 : 116) * s;
      ctx.save();
      ctx.shadowColor = "rgba(0,0,0,0.35)";
      ctx.shadowBlur = 30;
      rr(ctx, x, y, w, h, 24 * s);
      ctx.fillStyle = "rgba(15,23,42,0.82)";
      ctx.fill();
      ctx.restore();
      rr(ctx, x, y, 14 * s, h, 7 * s);
      ctx.fillStyle = o.accent;
      ctx.fill();
      ctx.textBaseline = "top";
      ctx.fillStyle = "#ffffff";
      ctx.font = `800 ${64 * s}px ${SANS}`;
      ctx.fillText(tx.title, x + 44 * s, y + 24 * s);
      ctx.fillStyle = "#cbd5e1";
      ctx.font = `500 ${36 * s}px ${SANS}`;
      ctx.fillText(tx.sub, x + 44 * s, y + 104 * s);
    } else {
      ctx.save();
      ctx.shadowColor = "rgba(0,0,0,0.7)";
      ctx.shadowBlur = 16;
      ctx.textBaseline = "top";
      ctx.textAlign = o.pos === "end" ? "right" : o.pos === "center" ? "center" : "left";
      const ax = o.pos === "end" ? W - M : o.pos === "center" ? W / 2 : M;
      ctx.fillStyle = "#ffffff";
      ctx.font = `800 ${72 * s}px ${SANS}`;
      ctx.fillText(tx.title, ax, y + 10 * s);
      ctx.font = `500 ${38 * s}px ${SANS}`;
      ctx.fillStyle = "#e2e8f0";
      ctx.fillText(tx.sub, ax, y + 118 * s);
      ctx.restore();
      const lw = Math.min(nw, 220 * s);
      ctx.fillStyle = o.accent;
      ctx.fillRect(o.pos === "end" ? W - M - lw : o.pos === "center" ? W / 2 - lw / 2 : M, y + 96 * s, lw, 8 * s);
    }
  } else if (o.kind === "tag") {
    ctx.font = `700 ${40 * s}px ${SANS}`;
    const label = tx.title + (tx.sub ? "  ·  " + tx.sub : "");
    const tw = ctx.measureText(label).width;
    const w = tw + 110 * s, h = 84 * s;
    const x = o.pos === "start" ? M : o.pos === "end" ? W - M - w : (W - w) / 2;
    const y = H - M - h;
    ctx.save();
    ctx.shadowColor = "rgba(0,0,0,0.35)";
    ctx.shadowBlur = 24;
    rr(ctx, x, y, w, h, h / 2);
    ctx.fillStyle = o.style === "minimal" ? "rgba(255,255,255,0.92)" : o.style === "bar" ? o.accent : "rgba(15,23,42,0.85)";
    ctx.fill();
    ctx.restore();
    ctx.beginPath();
    ctx.arc(x + 46 * s, y + h / 2, 12 * s, 0, Math.PI * 2);
    ctx.fillStyle = o.style === "bar" ? onAccent : o.accent;
    ctx.fill();
    ctx.fillStyle = o.style === "minimal" ? "#0f172a" : o.style === "bar" ? onAccent : "#ffffff";
    ctx.textBaseline = "middle";
    ctx.fillText(label, x + 76 * s, y + h / 2 + 2);
  } else {
    const sc = SCENES[o.scene];
    ctx.fillStyle = gradient(ctx, W, H, sc.a, sc.b, 135);
    ctx.fillRect(0, 0, W, H);
    decorate(ctx, W, H, "rings", o.accent);
    decorate(ctx, W, H, "dots", "#ffffff");
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = o.accent;
    ctx.fillRect(W / 2 - 60, H / 2 - 190 * s, 120, 10);
    ctx.fillStyle = "#ffffff";
    ctx.font = `900 ${150 * s}px ${SANS}`;
    ctx.fillText(tx.title, W / 2, H / 2 - 70 * s);
    ctx.fillStyle = "#cbd5e1";
    ctx.font = `500 ${48 * s}px ${SANS}`;
    ctx.fillText(tx.sub, W / 2, H / 2 + 50 * s);
    if (o.kind === "starting" && o.minutes > 0) {
      timer = { x: W / 2, y: H / 2 + 170 * s, size: 96 * s, color: o.accent };
      if (withTimer) {
        ctx.fillStyle = o.accent;
        ctx.font = `800 ${timer.size}px ${SANS}`;
        ctx.fillText(`${String(Math.floor(o.minutes)).padStart(2, "0")}:00`, timer.x, timer.y);
      }
    }
    if (o.handle) {
      ctx.fillStyle = "#e2e8f0";
      ctx.font = `600 ${36 * s}px ${SANS}`;
      ctx.fillText(o.handle, W / 2, H - 90);
    }
    ctx.textAlign = "left";
  }
  return { cv, timer };
}

/** Self-contained HTML for an OBS browser source: the overlay as an image, with optional animation and a live countdown. */
async function toHtml(o: O, title: string) {
  const { cv, timer } = render(o, false);
  const src = cv.toDataURL("image/png");
  const enter = o.anim === "fade" ? "@keyframes in{from{opacity:0}to{opacity:1}}" : o.anim === "slide" ? `@keyframes in{from{opacity:0;transform:translateX(${o.kind === "lower" || o.kind === "tag" ? (o.pos === "end" ? "6%" : "-6%") : "0"}) translateY(${o.kind === "lower" || o.kind === "tag" ? "0" : "4%"})}to{opacity:1;transform:none}}` : "";
  const anim = o.anim === "none" ? "" : "animation:in .8s cubic-bezier(.2,.8,.2,1) both;";
  const t = timer
    ? `<div id="t" style="position:absolute;left:${(timer.x / W) * 100}%;top:${(timer.y / H) * 100}%;transform:translate(-50%,-50%);font:800 ${(timer.size / H) * 100}cqh ${SANS.replace(/"/g, "'")};color:${timer.color}"></div>
<script>(function(){var end=Date.now()+${Math.round(o.minutes * 60000)},el=document.getElementById("t");function tick(){var s=Math.max(0,Math.round((end-Date.now())/1000));el.textContent=String(Math.floor(s/60)).padStart(2,"0")+":"+String(s%60).padStart(2,"0");if(s>0)setTimeout(tick,250)}tick()})();</script>`
    : "";
  return `<!doctype html>
<html><head><meta charset="utf-8"><title>${title.replace(/</g, "&lt;")}</title>
<meta name="viewport" content="width=1920,height=1080">
<style>html,body{margin:0;height:100%;background:transparent;overflow:hidden}#s{position:absolute;inset:0;margin:auto;width:min(100vw,177.78vh);height:min(100vh,56.25vw);container-type:size}img{position:absolute;inset:0;width:100%;height:100%;object-fit:contain;${anim}}${enter}</style>
</head><body><div id="s"><img src="${src}" alt="">${t}</div></body></html>
`;
}

export default function StreamOverlayMaker({ t, c }: ToolProps) {
  const [o, setO] = useState<O>(() => ({
    kind: "lower",
    texts: {
      lower: { title: t.sampleName, sub: t.sampleRole },
      starting: { title: t.startingTitle, sub: t.startingSub },
      brb: { title: t.brbTitle, sub: t.brbSub },
      tag: { title: t.sampleName, sub: "" },
    },
    accent: "#22d3ee",
    style: "glass",
    pos: "start",
    scene: "night",
    handle: "@mayabuilds",
    minutes: 5,
    scale: 1,
    anim: "slide",
  }));
  const set = <K extends keyof O>(k: K, v: O[K]) => setO((p) => ({ ...p, [k]: v }));
  const setText = (k: "title" | "sub", v: string) => setO((p) => ({ ...p, texts: { ...p.texts, [p.kind]: { ...p.texts[p.kind], [k]: v } } }));
  const deps = useMemo(() => [o], [o]);
  const full = o.kind === "starting" || o.kind === "brb";
  const base = `${o.kind}-${slugify(o.texts[o.kind].title, "overlay")}`;

  return (
    <div className="space-y-4">
      <Controls>
        <LSeg
          label={t.type}
          value={o.kind}
          onChange={(v) => set("kind", v)}
          options={[
            { value: "lower", label: t.lower },
            { value: "starting", label: t.starting },
            { value: "brb", label: t.brb },
            { value: "tag", label: t.tag },
          ]}
        />
        <ColorPick label={t.accent} value={o.accent} onChange={(v) => set("accent", v)} />
        {full ? (
          <Select label={t.scene} value={o.scene} onChange={(v) => set("scene", v)} containerClassName="w-36" options={Object.keys(SCENES).map((k) => ({ value: k, label: t["sc_" + k] ?? k }))} />
        ) : (
          <Select
            label={t.style}
            value={o.style}
            onChange={(v) => set("style", v as Style)}
            containerClassName="w-36"
            options={(["glass", "bar", "minimal"] as const).map((k) => ({ value: k, label: t["st_" + k] }))}
          />
        )}
      </Controls>
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="min-w-0 space-y-3 lg:sticky lg:top-20">
          <CanvasView label={t.previewAlt} deps={deps} draw={() => render(o).cv} checker={!full} />
          <PngActions make={() => canvasBlob(render(o).cv)} filename={`${base}-1920x1080.png`} t={t} c={c}>
            <Button type="button" variant="secondary" className="gap-1.5" onClick={async () => download(await toHtml(o, o.texts[o.kind].title), `${base}.html`, "text/html;charset=utf-8")}>
              <Code size={15} aria-hidden="true" />
              {t.downloadHtml}
            </Button>
          </PngActions>
          <p className="text-xs text-text-tertiary">{full ? t.hintFull : t.hintTransparent}</p>
        </div>
        <div className="space-y-4">
          <div className="panel space-y-3">
            <Input label={o.kind === "lower" || o.kind === "tag" ? t.name : t.heading} value={o.texts[o.kind].title} onChange={(e) => setText("title", e.target.value)} dir="auto" />
            <Input label={o.kind === "lower" ? t.role : o.kind === "tag" ? t.tagExtra : t.subheading} value={o.texts[o.kind].sub} onChange={(e) => setText("sub", e.target.value)} dir="auto" />
            {full && <Input label={t.handle} value={o.handle} onChange={(e) => set("handle", e.target.value)} dir="auto" />}
            {o.kind === "starting" && <NumberField label={t.countdown} value={o.minutes} onChange={(v) => set("minutes", v ?? 0)} min={0} max={180} suffix={t.min} hint={t.countdownHint} />}
            {!full && (
              <LSeg
                label={t.position}
                value={o.pos}
                onChange={(v) => set("pos", v)}
                options={[
                  { value: "start", label: t.left },
                  { value: "center", label: t.center },
                  { value: "end", label: t.right },
                ]}
              />
            )}
          </div>
          <div className="panel space-y-3">
            <Select
              label={t.animation}
              value={o.anim}
              onChange={(v) => set("anim", v as O["anim"])}
              containerClassName="w-full"
              options={[
                { value: "none", label: t.an_none },
                { value: "fade", label: t.an_fade },
                { value: "slide", label: t.an_slide },
              ]}
            />
            <MoreOptions c={c}>
              <div className="w-full space-y-3"><Sl label={t.textSize} v={Math.round(o.scale * 100)} set={(v) => set("scale", v / 100)} min={60} max={160} step={5} unit="%" /></div>
            </MoreOptions>
          </div>
          <p className="text-xs text-text-tertiary">{fmt(t.obsHint, { w: W, h: H })}</p>
        </div>
      </div>
    </div>
  );
}
