"use client";
import { useMemo, useState } from "react";
import { ArrowDown, ArrowUp, Code, Download, FileText, Plus, Trash2 } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { cn } from "@/lib/utils";
import { Check, Controls, ErrorText, Field, download, fmt, type ToolProps, MoreOptions } from "./kit";
import { CanvasView, ColorPick, ImagePick, canvasBlob, Swatches } from "./_creator/ui";
import { CODE_THEMES, MONO, SANS, avatar, canvas, gradient, isLight, rr, slugify, wrap } from "./_creator/draw";
import { drawLines, fitText } from "./_creator/card";
import { guessLang, highlight } from "./_creator/highlight";

const W = 1080, H = 1350;
type Theme = { a: string; b: string; fg: string; sub: string; accent: string; code: string };
const THEMES: Record<string, Theme> = {
  light: { a: "#ffffff", b: "#f1f5f9", fg: "#0f172a", sub: "#475569", accent: "#2563eb", code: "midnight" },
  dark: { a: "#0b1120", b: "#172033", fg: "#f8fafc", sub: "#cbd5e1", accent: "#38bdf8", code: "midnight" },
  cream: { a: "#fbf7ef", b: "#f3ead8", fg: "#1c1917", sub: "#57534e", accent: "#ea580c", code: "onedark" },
  violet: { a: "#3b0764", b: "#6d28d9", fg: "#ffffff", sub: "#e9d5ff", accent: "#facc15", code: "dracula" },
  mint: { a: "#ecfdf5", b: "#d1fae5", fg: "#064e3b", sub: "#065f46", accent: "#059669", code: "github" },
};
type Slide = { id: number; title: string; body: string; code: string; showCode: boolean };
type Deck = { theme: string; accent: string; name: string; handle: string; photo: HTMLImageElement | null; numbers: boolean; swipe: string };

function renderSlide(s: Slide, i: number, n: number, d: Deck) {
  const th = { ...THEMES[d.theme], accent: d.accent || THEMES[d.theme].accent };
  const { cv, ctx } = canvas(W, H);
  ctx.fillStyle = gradient(ctx, W, H, th.a, th.b, 160);
  ctx.fillRect(0, 0, W, H);
  // Accent bar at the top.
  ctx.fillStyle = th.accent;
  ctx.fillRect(0, 0, W, 14);
  const P = 96;
  const footY = H - 150;
  const cover = i === 0;
  let y = cover ? 260 : 170;
  if (!cover && d.numbers) {
    ctx.font = `800 40px ${SANS}`;
    ctx.fillStyle = th.accent;
    ctx.textBaseline = "top";
    ctx.fillText(String(i).padStart(2, "0"), P, 96);
  }
  const hasCode = s.showCode && s.code.trim();
  const titleMax = cover ? 132 : 84;
  const ft = fitText(ctx, s.title, W - P * 2, cover ? 560 : hasCode ? 260 : 380, titleMax, 48, 800, 1.1, cover ? 6 : 4);
  ctx.fillStyle = th.fg;
  drawLines(ctx, ft.lines, P, y, ft.lh, ft.size);
  y += ft.height + (cover ? 48 : 40);

  // Body: paragraphs and "- " bullets.
  const bodySize = cover ? 44 : 40;
  const lh = bodySize * 1.4;
  ctx.font = `400 ${bodySize}px ${SANS}`;
  const codeH = hasCode ? Math.min(560, footY - 60 - y - 40) : 0;
  const bodyLimit = footY - 60 - (hasCode ? codeH + 40 : 0);
  ctx.textBaseline = "top";
  for (const para of s.body.split("\n")) {
    if (y + lh > bodyLimit) break;
    const bullet = /^\s*[-*•]\s+/.test(para);
    const text = para.replace(/^\s*[-*•]\s+/, "");
    if (!text.trim()) {
      y += lh * 0.5;
      continue;
    }
    const x = bullet ? P + 48 : P;
    ctx.font = `400 ${bodySize}px ${SANS}`;
    const lines = wrap(ctx, text, W - P - x);
    if (bullet) {
      ctx.fillStyle = th.accent;
      ctx.beginPath();
      ctx.arc(P + 12, y + lh / 2, 9, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = cover ? th.sub : th.fg;
    for (const l of lines) {
      if (y + lh > bodyLimit) break;
      ctx.fillText(l, x, y + (lh - bodySize) / 2);
      y += lh;
    }
    y += lh * 0.25;
  }

  if (hasCode && codeH > 120) {
    const cy = Math.max(y + 20, footY - 60 - codeH);
    const ct = CODE_THEMES[th.code];
    const lines = highlight(s.code.replace(/\t/g, "  ").replace(/\s+$/, ""), guessLang(s.code));
    const longest = Math.max(16, ...lines.map((l) => Array.from(l.map((x) => x.v).join("")).length));
    const ip = 40;
    ctx.font = `10px ${MONO}`;
    const r = ctx.measureText("M").width / 10;
    const fs = Math.max(18, Math.min(34, (W - P * 2 - ip * 2) / (longest * r), (codeH - ip * 2 - 30) / (lines.length * 1.5)));
    const shown = Math.floor((codeH - ip * 2 - 30) / (fs * 1.5));
    const ph = Math.min(codeH, ip * 2 + 30 + Math.min(lines.length, shown) * fs * 1.5);
    rr(ctx, P, cy, W - P * 2, ph, 24);
    ctx.fillStyle = ct.bg;
    ctx.fill();
    ["#ff5f57", "#febc2e", "#28c840"].forEach((col, k) => {
      ctx.beginPath();
      ctx.arc(P + ip + k * 26, cy + 34, 8, 0, Math.PI * 2);
      ctx.fillStyle = col;
      ctx.fill();
    });
    ctx.save();
    rr(ctx, P, cy, W - P * 2, ph, 24);
    ctx.clip();
    ctx.font = `${fs}px ${MONO}`;
    ctx.textBaseline = "middle";
    const cw = ctx.measureText("M").width;
    lines.slice(0, shown).forEach((l, k) => {
      let x = P + ip;
      const ly = cy + 30 + ip + k * fs * 1.5 + fs * 0.75;
      for (const tk of l) {
        ctx.fillStyle = ct[tk.t] ?? ct.fg;
        ctx.fillText(tk.v, x, ly);
        x += Array.from(tk.v).length * cw;
      }
    });
    ctx.restore();
  }

  // Footer: author and page number / swipe hint.
  ctx.fillStyle = th.sub;
  ctx.globalAlpha = 0.25;
  ctx.fillRect(P, footY - 30, W - P * 2, 2);
  ctx.globalAlpha = 1;
  const av = 72;
  avatar(ctx, d.photo, d.name, P, footY, av, th.accent);
  ctx.textBaseline = "top";
  ctx.fillStyle = th.fg;
  ctx.font = `700 32px ${SANS}`;
  ctx.fillText(d.name, P + av + 22, footY + 4);
  ctx.fillStyle = th.sub;
  ctx.font = `400 26px ${SANS}`;
  ctx.fillText(d.handle, P + av + 22, footY + 44);
  ctx.textAlign = "right";
  ctx.textBaseline = "middle";
  if (cover && n > 1 && d.swipe) {
    ctx.font = `700 30px ${SANS}`;
    const tw = ctx.measureText(d.swipe + "  →").width;
    const bw = tw + 56;
    rr(ctx, W - P - bw, footY + av / 2 - 32, bw, 64, 32);
    ctx.fillStyle = th.accent;
    ctx.fill();
    ctx.fillStyle = isLight(th.accent) ? "#111111" : "#ffffff";
    ctx.fillText(d.swipe + "  →", W - P - 28, footY + av / 2 + 2);
  } else if (d.numbers) {
    ctx.font = `600 28px ${SANS}`;
    ctx.fillStyle = th.sub;
    ctx.fillText(`${i + 1}/${n}`, W - P, footY + av / 2);
  }
  ctx.textAlign = "left";
  return cv;
}

let nid = 100;

export default function CarouselMaker({ t, c }: ToolProps) {
  const [slides, setSlides] = useState<Slide[]>(() => [
    { id: 1, title: t.s1Title, body: t.s1Body, code: "", showCode: false },
    { id: 2, title: t.s2Title, body: t.s2Body, code: "", showCode: false },
    { id: 3, title: t.s3Title, body: t.s3Body, code: "const ids = new Set(users.map(u => u.id));\nconst missing = orders.filter(o => !ids.has(o.userId));", showCode: true },
    { id: 4, title: t.s4Title, body: t.s4Body, code: "", showCode: false },
  ]);
  const [deck, setDeck] = useState<Deck>(() => ({ theme: "light", accent: "", name: t.sampleName, handle: t.sampleHandle, photo: null, numbers: true, swipe: t.swipe }));
  const setD = <K extends keyof Deck>(k: K, v: Deck[K]) => setDeck((o) => ({ ...o, [k]: v }));
  const [cur, setCur] = useState(0);
  const [busy, setBusy] = useState<"" | "pdf" | "zip">("");
  const [err, setErr] = useState<string | null>(null);
  const idx = Math.min(cur, slides.length - 1);
  const upd = (id: number, patch: Partial<Slide>) => setSlides((l) => l.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  const move = (i: number, d: number) =>
    setSlides((l) => {
      const n = [...l];
      const [x] = n.splice(i, 1);
      n.splice(i + d, 0, x);
      return n;
    });
  const deps = useMemo(() => [slides[idx], idx, slides.length, deck], [slides, idx, deck]);
  const name = slugify(slides[0]?.title ?? "", "carousel");

  const exportPdf = async () => {
    setErr(null);
    setBusy("pdf");
    try {
      const { PDFDocument } = await import("pdf-lib");
      const pdf = await PDFDocument.create();
      pdf.setTitle(slides[0]?.title ?? "Carousel");
      if (deck.name) pdf.setAuthor(deck.name);
      for (let i = 0; i < slides.length; i++) {
        const blob = await canvasBlob(renderSlide(slides[i], i, slides.length, deck), "image/jpeg", 0.92);
        const img = await pdf.embedJpg(await blob.arrayBuffer());
        const page = pdf.addPage([W, H]);
        page.drawImage(img, { x: 0, y: 0, width: W, height: H });
        await new Promise((r) => setTimeout(r, 0));
      }
      const bytes = await pdf.save();
      download(new Blob([bytes as BlobPart], { type: "application/pdf" }), `${name}.pdf`);
    } catch {
      setErr(c.error);
    } finally {
      setBusy("");
    }
  };
  const exportZip = async () => {
    setErr(null);
    setBusy("zip");
    try {
      const JSZip = (await import("jszip")).default;
      const zip = new JSZip();
      for (let i = 0; i < slides.length; i++) zip.file(`${name}-${String(i + 1).padStart(2, "0")}.png`, await canvasBlob(renderSlide(slides[i], i, slides.length, deck)));
      download(await zip.generateAsync({ type: "blob" }), `${name}-slides.zip`);
    } catch {
      setErr(c.error);
    } finally {
      setBusy("");
    }
  };

  return (
    <div className="space-y-4">
      <Controls>
        <Swatches
          label={t.theme}
          value={deck.theme}
          onChange={(v) => setDeck((o) => ({ ...o, theme: v, accent: "" }))}
          options={Object.keys(THEMES).map((k) => ({ value: k, label: t["th_" + k] ?? k, css: `linear-gradient(135deg, ${THEMES[k].a}, ${THEMES[k].b} 60%, ${THEMES[k].accent} 60%)` }))}
        />
        <ColorPick label={t.accent} value={deck.accent || THEMES[deck.theme].accent} onChange={(v) => setD("accent", v)} />
        <div className="w-48 max-w-full">
          <Input label={t.name} value={deck.name} onChange={(e) => setD("name", e.target.value)} dir="auto" />
        </div>
        <div className="w-48 max-w-full">
          <Input label={t.handle} value={deck.handle} onChange={(e) => setD("handle", e.target.value)} dir="auto" />
        </div>
        <ImagePick label={t.photo} img={deck.photo} onPick={(i) => setD("photo", i)} onClear={() => setD("photo", null)} change={t.upload} remove={c.remove} error={t.badImage} round />
      </Controls>
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)]">
        <div className="min-w-0 space-y-3">
          {slides.map((s, i) => (
            <div key={s.id} className={cn("panel space-y-3", i === idx && "border-brand-primary")} onFocus={() => setCur(i)} onClick={() => setCur(i)}>
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-text-primary">{fmt(i === 0 ? t.coverN : t.slideN, { n: i + 1 })}</span>
                <div className="flex items-center gap-1">
                  <IconButton label={c.moveUp} size="sm" variant="ghost" disabled={i === 0} onClick={() => (move(i, -1), setCur(i - 1))}>
                    <ArrowUp size={15} aria-hidden="true" />
                  </IconButton>
                  <IconButton label={c.moveDown} size="sm" variant="ghost" disabled={i === slides.length - 1} onClick={() => (move(i, 1), setCur(i + 1))}>
                    <ArrowDown size={15} aria-hidden="true" />
                  </IconButton>
                  <IconButton label={c.remove} size="sm" variant="ghost" disabled={slides.length <= 1} onClick={() => setSlides((l) => l.filter((x) => x.id !== s.id))}>
                    <Trash2 size={15} aria-hidden="true" />
                  </IconButton>
                </div>
              </div>
              <Input label={t.title} value={s.title} onChange={(e) => upd(s.id, { title: e.target.value })} dir="auto" />
              <Field label={t.body} htmlFor={`cm-b-${s.id}`}>
                <textarea id={`cm-b-${s.id}`} className="field min-h-24 resize-y" dir="auto" value={s.body} onChange={(e) => upd(s.id, { body: e.target.value })} />
              </Field>
              {s.showCode ? (
                <Field label={t.code} htmlFor={`cm-c-${s.id}`}>
                  <textarea id={`cm-c-${s.id}`} className="code-field min-h-24" dir="ltr" wrap="off" spellCheck={false} value={s.code} onChange={(e) => upd(s.id, { code: e.target.value })} />
                  <Button type="button" size="sm" variant="ghost" className="mt-1" onClick={() => upd(s.id, { showCode: false })}>
                    {t.removeCode}
                  </Button>
                </Field>
              ) : (
                <Button type="button" size="sm" variant="ghost" className="gap-1.5" onClick={() => upd(s.id, { showCode: true })}>
                  <Code size={15} aria-hidden="true" />
                  {t.addCode}
                </Button>
              )}
            </div>
          ))}
          <Button
            type="button"
            variant="secondary"
            className="w-full gap-1.5"
            disabled={slides.length >= 20}
            onClick={() => {
              setSlides((l) => [...l, { id: nid++, title: t.newTitle, body: "", code: "", showCode: false }]);
              setCur(slides.length);
            }}
          >
            <Plus size={15} aria-hidden="true" />
            {t.addSlide}
          </Button>
        </div>
        <div className="order-first min-w-0 space-y-3 lg:sticky lg:top-20 lg:order-none">
          <CanvasView label={fmt(t.previewAlt, { n: idx + 1 })} deps={deps} draw={() => renderSlide(slides[idx], idx, slides.length, deck)} className="[&_canvas]:max-h-[60vh]" />
          <div className="flex flex-wrap gap-1.5" role="tablist" aria-label={t.slides}>
            {slides.map((s, i) => (
              <button
                key={s.id}
                type="button"
                role="tab"
                aria-selected={i === idx}
                onClick={() => setCur(i)}
                className={cn("h-9 min-w-9 rounded-lg border px-2 text-sm tabular-nums", i === idx ? "border-brand-primary bg-brand-primary-light text-text-primary" : "border-border text-text-secondary hover:border-border-hover")}
              >
                {i + 1}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="primary" className="gap-1.5" isLoading={busy === "pdf"} disabled={!!busy} onClick={exportPdf}>
              <FileText size={15} aria-hidden="true" />
              {t.downloadPdf}
            </Button>
            <Button type="button" variant="secondary" className="gap-1.5" isLoading={busy === "zip"} disabled={!!busy} onClick={exportZip}>
              <Download size={15} aria-hidden="true" />
              {t.downloadPngs}
            </Button>
          </div>
          <p className="text-xs text-text-tertiary">{fmt(t.pdfHint, { n: slides.length })}</p>
          <ErrorText msg={err} />
          <MoreOptions c={c}>
            <div className="w-full space-y-3">
              <div className="space-y-3">
                <Check label={t.numbers} v={deck.numbers} set={(v) => setD("numbers", v)} />
                <Input label={t.swipeLabel} value={deck.swipe} onChange={(e) => setD("swipe", e.target.value)} dir="auto" />
              </div>
            </div>
          </MoreOptions>
        </div>
      </div>
    </div>
  );
}
