"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Textarea } from "@/components/ui/Textarea";
import { Download, FileText, Trash2, Upload } from "@/components/icons";
import { Check, Controls, ErrorText, Field, PaneHeader, Segmented, download, fmt, type ToolProps } from "./kit";
import { loadPdfLib, pdfBlob } from "./pdf";
import { BLEED, MM, SIZES, cropMarks, sheetLayout, vcard, type CardData, type PaperId, type SizeId } from "./_vision-sc/card";
import { drawGuides, drawSide, type BackMode, type Qr, type Style, type Template } from "./_vision-sc/card-draw";

const SAMPLE: CardData = {
  name: "Maya Okafor",
  title: "Product Designer",
  company: "Northwind Studio",
  phone: "+1 415 555 0142",
  email: "maya@northwind.example",
  website: "northwind.example",
  address: "200 Market St, San Francisco",
  tagline: "Design that ships",
};
const EMPTY: CardData = { name: "", title: "", company: "", phone: "", email: "", website: "", address: "", tagline: "" };
const DPI = 300;
const PT = DPI / 72;

type Logo = (CanvasImageSource & { width: number; height: number }) | null;

let qrLib: Promise<typeof import("qrcode")> | null = null;
const loadQr = () => (qrLib ??= import("qrcode").then((m) => (m as unknown as { default?: typeof import("qrcode") }).default ?? m));

function canvasPng(cv: HTMLCanvasElement): Promise<Blob> {
  return new Promise((res, rej) => cv.toBlob((b) => (b ? res(b) : rej(new Error("png"))), "image/png"));
}
const slug = (s: string) => s.trim().toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "") || "business-card";

export default function BusinessCardMaker({ t, c }: ToolProps) {
  const [d, setD] = useState<CardData>(SAMPLE);
  const [style, setStyle] = useState<Style>({ template: "modern", accent: "#1f4e79", ink: "#1b1f24", font: "sans", size: "us" });
  const [back, setBack] = useState<BackMode>("qr");
  const [logo, setLogo] = useState<Logo>(null);
  const [logoName, setLogoName] = useState("");
  const [qr, setQr] = useState<Qr | null>(null);
  const [guides, setGuides] = useState(true);
  const [paper, setPaper] = useState<PaperId>("letter");
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const front = useRef<HTMLCanvasElement>(null);
  const rear = useRef<HTMLCanvasElement>(null);
  const fileIn = useRef<HTMLInputElement>(null);

  const vc = useMemo(() => vcard(d), [d]);

  useEffect(() => {
    let live = true;
    if (back !== "qr") return;
    loadQr()
      .then((q) => {
        const m = q.create(vc, { errorCorrectionLevel: "M" }).modules;
        if (live) setQr({ size: m.size, data: m.data as unknown as Uint8Array });
      })
      .catch(() => live && setErr(t.qrError));
    return () => {
      live = false;
    };
  }, [vc, back, t.qrError]);

  // Live preview: draw at ~2x the on-screen size, with trim and safe guides when wanted.
  useEffect(() => {
    const scale = 3;
    for (const [cv, side] of [
      [front.current, "front"],
      [rear.current, "back"],
    ] as const) {
      if (!cv) continue;
      drawSide(cv, side, d, style, back, logo, qr, scale, guides);
      if (guides) drawGuides(cv, style.size, scale, true);
    }
  }, [d, style, back, logo, qr, guides]);

  const set = (k: keyof CardData) => (e: { target: { value: string } }) => setD((x) => ({ ...x, [k]: e.target.value }));
  const sty = <K extends keyof Style>(k: K, v: Style[K]) => setStyle((s) => ({ ...s, [k]: v }));

  const onLogo = async (f: File | undefined) => {
    if (!f) return;
    try {
      const bmp = await createImageBitmap(f);
      setLogo(bmp);
      setLogoName(f.name);
      setErr("");
    } catch {
      setErr(fmt(t.logoError, { name: f.name }));
    }
  };

  const render = (side: "front" | "back", bleed: boolean) => {
    const cv = document.createElement("canvas");
    drawSide(cv, side, d, style, back, logo, qr, PT, bleed);
    return cv;
  };

  const savePng = async (side: "front" | "back") => {
    const blob = await canvasPng(render(side, false));
    download(blob, `${slug(d.name)}-${side}.png`, "image/png");
  };

  const savePdf = async (kind: "card" | "sheet") => {
    setBusy(kind);
    setErr("");
    try {
      const { PDFDocument, rgb } = await loadPdfLib();
      const pdf = await PDFDocument.create();
      pdf.setTitle(fmt(t.pdfTitle, { name: d.name || t.card }));
      pdf.setCreator("Nifkit");
      const sides: ("front" | "back")[] = back === "blank" ? ["front"] : ["front", "back"];
      const { w, h } = SIZES[style.size];
      const mark = (pg: ReturnType<typeof pdf.addPage>, segs: [number, number, number, number][]) => {
        const H = pg.getHeight();
        for (const [x1, y1, x2, y2] of segs) pg.drawLine({ start: { x: x1, y: H - y1 }, end: { x: x2, y: H - y2 }, thickness: 0.25, color: rgb(0, 0, 0) });
      };
      for (const side of sides) {
        if (kind === "card") {
          const img = await pdf.embedPng(await (await canvasPng(render(side, true))).arrayBuffer());
          const m = 12 * MM;
          const pg = pdf.addPage([w + 2 * m, h + 2 * m]);
          pg.drawImage(img, { x: m - BLEED, y: m - BLEED, width: w + 2 * BLEED, height: h + 2 * BLEED });
          mark(pg, cropMarks(m, m, 1, 1, w, h, BLEED + 1 * MM, 5 * MM));
        } else {
          const img = await pdf.embedPng(await (await canvasPng(render(side, false))).arrayBuffer());
          const L = sheetLayout(style.size, paper, side === "back");
          const pg = pdf.addPage([L.page.w, L.page.h]);
          for (const sl of L.slots) pg.drawImage(img, { x: sl.x, y: L.page.h - sl.y - h, width: w, height: h });
          mark(pg, cropMarks(L.x0, L.y0, L.cols, L.rows, w, h));
        }
      }
      const bytes = await pdf.save();
      download(pdfBlob(bytes), `${slug(d.name)}-${kind === "card" ? "print" : "sheet"}.pdf`, "application/pdf");
    } catch {
      setErr(t.pdfError);
    } finally {
      setBusy("");
    }
  };

  const perSheet = sheetLayout(style.size, paper).slots.length;
  const sizeLabel = (s: SizeId) => `${t[`size_${s}`]} (${SIZES[s].label})`;

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
      <Controls className="space-y-3">
        <PaneHeader label={t.details}>
          <Button variant="ghost" size="sm" onClick={() => setD((x) => (x.name || x.email ? EMPTY : SAMPLE))}>
            {d.name || d.email ? t.clear : t.example}
          </Button>
        </PaneHeader>
        <Field label={t.name} htmlFor="bc-name">
          <Input id="bc-name" value={d.name} onChange={set("name")} dir="auto" autoComplete="name" />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t.jobTitle} htmlFor="bc-title">
            <Input id="bc-title" value={d.title} onChange={set("title")} dir="auto" />
          </Field>
          <Field label={t.company} htmlFor="bc-company">
            <Input id="bc-company" value={d.company} onChange={set("company")} dir="auto" />
          </Field>
        </div>
        <Field label={t.phone} htmlFor="bc-phone">
          <Input id="bc-phone" type="tel" value={d.phone} onChange={set("phone")} dir="ltr" autoComplete="tel" />
        </Field>
        <Field label={t.email} htmlFor="bc-email">
          <Input id="bc-email" type="email" value={d.email} onChange={set("email")} dir="ltr" autoComplete="email" />
        </Field>
        <Field label={t.website} htmlFor="bc-web">
          <Input id="bc-web" value={d.website} onChange={set("website")} dir="ltr" />
        </Field>
        <Field label={t.address} htmlFor="bc-addr">
          <Textarea id="bc-addr" rows={2} value={d.address} onChange={set("address")} dir="auto" />
        </Field>
        <Field label={t.tagline} htmlFor="bc-tag" hint={t.taglineHint}>
          <Input id="bc-tag" value={d.tagline} onChange={set("tagline")} dir="auto" />
        </Field>

        <PaneHeader label={t.design} />
        <Field label={t.template}>
          <Segmented<Template>
            value={style.template}
            onChange={(v) => sty("template", v)}
            label={t.template}
            options={(["classic", "modern", "bold", "minimal"] as const).map((v) => ({ value: v, label: t[`tpl_${v}`] }))}
          />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t.accent} htmlFor="bc-accent">
            <input id="bc-accent" type="color" className="color-input" value={style.accent} onChange={(e) => sty("accent", e.target.value)} />
          </Field>
          <Field label={t.textColor} htmlFor="bc-ink">
            <input id="bc-ink" type="color" className="color-input" value={style.ink} onChange={(e) => sty("ink", e.target.value)} />
          </Field>
        </div>
        <Select
          label={t.font}
          value={style.font}
          onChange={(v) => sty("font", v as Style["font"])}
          options={[
            { value: "sans", label: t.fontSans },
            { value: "serif", label: t.fontSerif },
            { value: "rounded", label: t.fontRounded },
          ]}
        />
        <Select label={t.cardSize} value={style.size} onChange={(v) => sty("size", v as SizeId)} options={(["us", "eu", "jp"] as const).map((s) => ({ value: s, label: sizeLabel(s) }))} />
        <Field label={t.logo} hint={t.logoHint}>
          <div className="flex flex-wrap items-center gap-2">
            <input ref={fileIn} type="file" accept="image/*" className="sr-only" tabIndex={-1} aria-hidden="true" onChange={(e) => (onLogo(e.target.files?.[0]), (e.target.value = ""))} />
            <Button variant="secondary" size="sm" onClick={() => fileIn.current?.click()}>
              <Upload size={16} aria-hidden="true" />
              {logo ? t.replaceLogo : t.addLogo}
            </Button>
            {logo && (
              <>
                <span className="min-w-0 max-w-40 truncate text-[13px] text-text-secondary" dir="auto">
                  {logoName}
                </span>
                <Button variant="ghost" size="sm" onClick={() => setLogo(null)} aria-label={t.removeLogo}>
                  <Trash2 size={16} aria-hidden="true" />
                </Button>
              </>
            )}
          </div>
        </Field>
        <Field label={t.backSide}>
          <Segmented<BackMode>
            value={back}
            onChange={setBack}
            label={t.backSide}
            options={[
              { value: "qr", label: t.backQr },
              { value: "logo", label: t.backLogo },
              { value: "blank", label: t.backBlank },
            ]}
          />
        </Field>
      </Controls>

      <div className="min-w-0 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-text-primary">{t.preview}</h2>
          <Check label={t.guides} v={guides} set={setGuides} />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <figure className="space-y-1.5">
            <canvas ref={front} role="img" aria-label={t.front} className="h-auto w-full rounded-lg shadow-md ring-1 ring-border" />
            <figcaption className="text-[13px] text-text-secondary">{t.front}</figcaption>
          </figure>
          <figure className="space-y-1.5">
            <canvas ref={rear} role="img" aria-label={t.back} className="h-auto w-full rounded-lg shadow-md ring-1 ring-border" />
            <figcaption className="text-[13px] text-text-secondary">{back === "qr" ? t.backQrCaption : t.back}</figcaption>
          </figure>
        </div>
        {guides && <p className="text-[13px] text-text-secondary">{t.guidesNote}</p>}
        <ErrorText msg={err} />

        <div className="panel space-y-3">
          <PaneHeader label={t.export} />
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={() => savePng("front")}>
              <Download size={16} aria-hidden="true" />
              {t.pngFront}
            </Button>
            {back !== "blank" && (
              <Button variant="secondary" onClick={() => savePng("back")}>
                <Download size={16} aria-hidden="true" />
                {t.pngBack}
              </Button>
            )}
            <Button variant="secondary" onClick={() => download(vc, `${slug(d.name)}.vcf`, "text/vcard;charset=utf-8")}>
              <Download size={16} aria-hidden="true" />
              {t.vcf}
            </Button>
          </div>
          <div className="flex flex-wrap items-end gap-2">
            <Button variant="primary" disabled={!!busy} onClick={() => savePdf("card")}>
              <FileText size={16} aria-hidden="true" />
              {busy === "card" ? t.making : t.pdfCard}
            </Button>
            <Select
              aria-label={t.paper}
              value={paper}
              onChange={(v) => setPaper(v as PaperId)}
              options={[
                { value: "letter", label: t.letter },
                { value: "a4", label: t.a4 },
              ]}
              containerClassName="w-36"
            />
            <Button variant="secondary" disabled={!!busy} onClick={() => savePdf("sheet")}>
              <FileText size={16} aria-hidden="true" />
              {busy === "sheet" ? t.making : fmt(t.pdfSheet, { n: perSheet })}
            </Button>
          </div>
          <p className="text-[13px] text-text-secondary">{t.printNote}</p>
        </div>
      </div>
    </div>
  );
}
