"use client";
// Greeting card maker: front, inside and back of a card for any occasion, drawn live, with print sheets that fold into
// a real card. Texts, colours and the photo stay in this browser.
import { useCallback, useEffect, useMemo, useState } from "react";
import { FileText, Image as ImageIcon, ImagePlus, Print, Redo, Shuffle, Undo } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Slider } from "@/components/ui/Slider";
import { Textarea } from "@/components/ui/Textarea";
import { Check, ColorField, EditorLayout, ErrorText, InspectorSection, MoreOptions, Segmented, download, fmt, fmtCount, type ToolProps } from "./kit";
import { CanvasToolbar, InspectorHint, PresetGallery, SwatchRow, ToolbarButton, ToolbarDivider } from "./kit-inspector";
import { canvasToBlob } from "./_image-3/img";
import { DataBar } from "./_tk-productivity/BoardBar";
import { printHtml, useLocalDoc } from "./_tk-productivity/store";
import { ARTS, type ArtId } from "./_occasions/cardart";
import { FONTS, LAYOUTS, MAX_NAMES, NAME, OCCASIONS, PALETTES, SIZES, cardSize, drawPanel, drawSheet, foldOf, inkOf, messagesFor, nameList, newCard, parseCard, sheets, switchOccasion, withName, type CardDoc, type FontId, type Layout, type Occasion, type PaletteId, type Panel, type PaperId, type Pic, type SizeId } from "./_occasions/card";
import { MM } from "./_occasions/export";
import { FONT_NAMES, loadFace } from "./_occasions/faces";
import { Paper, paint, type Draw } from "./_occasions/paper";
import { PhotoFields, usePhoto } from "./_occasions/photo";

type View = "front" | "inside" | "back" | "print";
const VIEWS: View[] = ["front", "inside", "back", "print"];

const loadCard = (d: CardDoc) =>
  Promise.all([loadFace(d.font, d.title), loadFace(d.body, d.sub), loadFace(d.body, d.left), loadFace(d.body, d.back), loadFace(d.body, `${d.dear} ${d.message} ${d.sign} ${d.names}`)]).then((x) => x.some(Boolean));

/** Space between the two sides of the paper in the preview, in mm. */
const GAP = 8;

export default function GreetingCardMaker({ t, c }: ToolProps) {
  const { doc, setDoc, status, ready, undo, redo, canUndo, canRedo, checkpoint } = useLocalDoc<CardDoc>("nifkit:greeting-card", () => newCard(t), parseCard);
  const [view, setView] = useState<View>("front");
  const [fonts, setFonts] = useState(0);
  const [thumbs, setThumbs] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");

  const set = useCallback((p: Partial<CardDoc>, history = true) => setDoc((d) => ({ ...d, ...p }), history), [setDoc]);

  const { photo, bad, input, pick } = usePhoto("gc-", doc.photo, ready, (id) => {
    set({ photo: id, zoom: 1, px: 0.5, py: 0.5 });
    setView("front");
  });

  useEffect(() => {
    let live = true;
    loadCard(doc).then((fresh) => fresh && live && setFonts((n) => n + 1));
    return () => {
      live = false;
    };
  }, [doc]);

  const names = useMemo(() => nameList(doc.names), [doc.names]);
  const card = useMemo(() => withName(doc, names[0] ?? ""), [doc, names]);
  const [w, h] = cardSize(doc.size, doc.paper);
  const fold = foldOf(doc.size);
  const plan = useMemo(() => sheets(doc.size, doc.paper), [doc.size, doc.paper]);

  // Little pictures of every occasion and layout, in the card's own shape.
  useEffect(() => {
    let live = true;
    const id = window.setTimeout(async () => {
      await Promise.all(OCCASIONS.map((o) => loadCard({ ...newCard(t, o), sub: "", message: "", dear: "", sign: "" })));
      if (!live) return;
      const out: Record<string, string> = {};
      const shot = (d: CardDoc, p: Pic) => {
        const cv = paint(100, 100, 1.9, (g, k) => drawPanel(g, "front", d, 100 * k, 100 * k, p));
        return cv.toDataURL("image/png");
      };
      for (const o of OCCASIONS) out[`o_${o}`] = shot({ ...newCard(t, o), sub: "", scale: 115 }, null);
      for (const l of LAYOUTS) out[`l_${l}`] = shot({ ...card, layout: l, sub: "", scale: 115, shape: doc.shape === "full" ? "rounded" : doc.shape }, photo);
      setThumbs(out);
    }, 250);
    return () => {
      live = false;
      window.clearTimeout(id);
    };
  }, [t, doc.art, doc.palette, doc.bg, doc.ink, doc.font, doc.shape, photo, fonts]); // eslint-disable-line react-hooks/exhaustive-deps

  const spread = useCallback<Draw>(
    (g, k) => {
      drawPanel(g, "left", card, w * k, h * k, photo);
      g.save();
      if (fold === "top") g.translate(0, h * k);
      else g.translate(w * k, 0);
      drawPanel(g, "right", card, w * k, h * k, photo);
      g.restore();
      // The fold, as a soft shadow.
      g.fillStyle = "#0000000f";
      if (fold === "top") g.fillRect(0, h * k - 1.5, w * k, 3);
      else g.fillRect(w * k - 1.5, 0, 3, h * k);
    },
    [card, w, h, fold, photo, fonts], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const one = useCallback<Draw>((g, k) => drawPanel(g, view === "back" ? "back" : "front", card, w * k, h * k, photo), [card, w, h, photo, view, fonts]); // eslint-disable-line react-hooks/exhaustive-deps
  const sheetDraws = useMemo<Draw[]>(() => plan.map((s) => (g, k) => drawSheet(g, s, card, k, photo)), [plan, card, photo, fonts]); // eslint-disable-line react-hooks/exhaustive-deps

  // Both sides of the paper in one picture: wide sheets above each other, tall sheets side by side.
  const both = useCallback<Draw>(
    (g, k) =>
      plan.forEach((s, i) => {
        g.save();
        if (s.w > s.h) g.translate(0, i * (s.h + GAP) * k);
        else g.translate(i * (s.w + GAP) * k, 0);
        sheetDraws[i](g, k);
        g.strokeStyle = "#00000024";
        g.lineWidth = Math.max(1, 0.3 * k);
        g.strokeRect(0, 0, s.w * k, s.h * k);
        g.restore();
      }),
    [plan, sheetDraws],
  );
  const size = view === "inside" ? (fold === "top" ? [w, 2 * h] : [2 * w, h]) : [w, h];
  const [{ w: sw, h: sh }] = plan;
  const seen = view !== "print" ? size : plan.length < 2 ? [sw, sh] : sw > sh ? [sw, 2 * sh + GAP] : [2 * sw + GAP, sh];
  const show = (v: View) => () => {
    checkpoint();
    setView(v);
  };

  const base = `card-${doc.occasion}`;
  const run = async (kind: "sheets" | "shop" | "png" | "print") => {
    setBusy(kind);
    setErr("");
    try {
      await loadCard(doc);
      if (kind === "png") {
        const cv = view === "print" ? paint(plan[0].w, plan[0].h, 8, sheetDraws[0]) : paint(size[0], size[1], 1800 / Math.min(w, h), view === "inside" ? spread : one);
        return download(await canvasToBlob(cv, "image/png"), `${base}-${view}.png`, "image/png");
      }
      const people = names.length ? names : [""];
      // 300 dots per inch for a few cards, 200 for a long list so the file stays a sensible size.
      const k = (people.length > 4 ? 200 : 300) / 25.4;
      const page = async (pw: number, ph: number, draw: Draw) => {
        const cv = paint(pw, ph, k, draw);
        const b = await canvasToBlob(cv, "image/jpeg", 0.93);
        // Give the memory back at once: a list of names makes many large pages.
        cv.width = cv.height = 0;
        return new Uint8Array(await b.arrayBuffer());
      };
      if (kind === "print") {
        const urls: string[] = [];
        for (const n of people) {
          const d = withName(doc, n);
          for (const s of plan) urls.push(URL.createObjectURL(new Blob([(await page(s.w, s.h, (g, q) => drawSheet(g, s, d, q, photo))) as BlobPart], { type: "image/jpeg" })));
        }
        const land = plan[0].w > plan[0].h;
        printHtml(`<!doctype html><title>${base}</title><style>@page{size:${doc.paper === "letter" ? "letter" : "A4"} ${land ? "landscape" : "portrait"};margin:0}body{margin:0}img{display:block;width:100vw;height:auto;break-after:page}img:last-child{break-after:auto}</style>${urls.map((u) => `<img src="${u}" alt="">`).join("")}`);
        setTimeout(() => urls.forEach((u) => URL.revokeObjectURL(u)), 120_000);
        return;
      }
      const { PDFDocument } = await import("pdf-lib");
      const pdf = await PDFDocument.create();
      const add = async (pw: number, ph: number, draw: Draw) => {
        const img = await pdf.embedJpg(await page(pw, ph, draw));
        pdf.addPage([pw * MM, ph * MM]).drawImage(img, { x: 0, y: 0, width: pw * MM, height: ph * MM });
      };
      for (const n of people) {
        const d = withName(doc, n);
        if (kind === "sheets") for (const s of plan) await add(s.w, s.h, (g, q) => drawSheet(g, s, d, q, photo));
        // A print shop trims 3 mm on every side.
        else for (const p of ["front", "left", "right", "back"] as Panel[]) await add(w + 6, h + 6, (g, q) => drawPanel(g, p, d, (w + 6) * q, (h + 6) * q, photo));
      }
      download(new Blob([(await pdf.save()) as BlobPart], { type: "application/pdf" }), `${base}${kind === "shop" ? "-print-shop" : ""}.pdf`, "application/pdf");
    } catch {
      setErr(t.saveErr);
    } finally {
      setBusy("");
    }
  };

  const ideas = messagesFor(doc.occasion, t);
  const nextIdea = () => {
    checkpoint();
    set({ message: ideas[(ideas.indexOf(doc.message) + 1) % ideas.length] }, false);
    setView("inside");
  };
  const colors = inkOf(doc);
  const inches = (mm: number) => (mm / 25.4).toLocaleString(undefined, { maximumFractionDigits: 1 });
  const dim = (s: SizeId) => {
    const [a, b] = cardSize(s, doc.paper);
    return doc.paper === "letter" ? `${inches(a)} x ${inches(b)} in` : `${Math.round(a)} x ${Math.round(b)} mm`;
  };
  const steps = fold === "quarter" ? [t.how_quarter1, t.how_quarter2] : [t.how_duplex, fold === "top" ? t.how_top : t.how_side];
  const cut = doc.size !== "half" && doc.size !== "quarter";

  const fit = (a: number, b: number) => ({ width: `min(100cqw, calc(100cqh * ${a / b}))`, aspectRatio: `${a} / ${b}` });
  const canvas = (
    <div className="flex h-full w-full min-w-0 flex-col items-center gap-3">
      <Segmented<View> size="sm" label={t.viewLabel} value={view} onChange={setView} options={VIEWS.map((v) => ({ value: v, label: t[`view_${v}`] }))} />
      {/* One canvas for every view: swapping several live canvases in and out can crash Chromium's renderer. */}
      <div className="flex min-h-0 w-full flex-1 items-center justify-center [container-type:size]">
        <Paper w={seen[0]} h={seen[1]} draw={view === "print" ? both : view === "inside" ? spread : one} label={fmt(t.previewAlt, { part: t[`view_${view}`], occasion: t[`occ_${doc.occasion}`] })} className={view === "print" ? "block" : "block shadow-card"} style={fit(seen[0], seen[1])} />
      </div>
      {view === "print" && (
        <ol className="mx-auto max-w-prose shrink-0 list-inside list-decimal text-xs text-text-secondary">
          {steps.map((x) => (
            <li key={x}>{x}</li>
          ))}
          {cut && <li>{t.how_cut}</li>}
        </ol>
      )}
    </div>
  );

  const toolbar = (
    <CanvasToolbar label={t.tools}>
      <ToolbarButton label={doc.photo ? t.replacePhoto : t.addPhoto} onClick={pick}>
        <ImagePlus />
      </ToolbarButton>
      <ToolbarButton label={t.shuffle} disabled={doc.art === "none" && !doc.photo} onClick={() => (set({ seed: doc.seed + 1 }), setView("front"))}>
        <Shuffle />
      </ToolbarButton>
      <ToolbarDivider />
      <ToolbarButton label={t.undo} shortcut="mod+Z" disabled={!canUndo} onClick={undo}>
        <Undo />
      </ToolbarButton>
      <ToolbarButton label={t.redo} shortcut="mod+Shift+Z" disabled={!canRedo} onClick={redo}>
        <Redo />
      </ToolbarButton>
    </CanvasToolbar>
  );

  const area = (k: "left" | "dear" | "message" | "sign" | "title" | "sub" | "back", v: View, rows: number, max: number, placeholder = "") => (
    <div>
      <label className="label" htmlFor={`gc-${k}`}>
        {t[`f_${k}`]}
      </label>
      {rows > 1 ? (
        <Textarea id={`gc-${k}`} rows={rows} dir="auto" maxLength={max} placeholder={placeholder} value={doc[k]} onFocus={show(v)} onChange={(e) => set({ [k]: e.target.value }, false)} />
      ) : (
        <Input id={`gc-${k}`} dir="auto" maxLength={max} placeholder={placeholder} value={doc[k]} onFocus={show(v)} onChange={(e) => set({ [k]: e.target.value }, false)} />
      )}
    </div>
  );
  const fontOptions = FONTS.map((f) => ({ value: f, label: FONT_NAMES[f] }));

  const inspector = (
    <>
      <InspectorSection label={t.occasion}>
        <PresetGallery<Occasion>
          label={t.occasion}
          columns={3}
          captions
          value={doc.occasion}
          items={OCCASIONS.map((o) => ({ value: o, label: t[`occ_${o}`], src: thumbs[`o_${o}`] }))}
          onPick={(o) => {
            setDoc((d) => switchOccasion(d, o, t));
            setView("front");
          }}
        />
      </InspectorSection>
      <InspectorSection label={t.frontText}>
        <div className="space-y-3">
          {area("title", "front", 2, 120)}
          {area("sub", "front", 1, 160, t.subHint)}
        </div>
      </InspectorSection>
      <InspectorSection label={t.view_inside}>
        <div className="space-y-3">
          <div>
            <label className="label" htmlFor="gc-names">
              {t.namesTitle}
            </label>
            <Textarea id="gc-names" rows={2} dir="auto" maxLength={3000} placeholder={t.namesPlaceholder} value={doc.names} onFocus={show("inside")} onChange={(e) => set({ names: e.target.value }, false)} />
            <p className="mt-1 text-xs text-text-tertiary">{names.length > 1 ? fmtCount(t, "cards", names.length) : fmt(t.namesHint, { max: MAX_NAMES })}</p>
          </div>
          {area("dear", "inside", 1, 120)}
          {doc.dear.includes(NAME) && !names.length && <InspectorHint>{fmt(t.dearHint, { tag: NAME })}</InspectorHint>}
          {area("message", "inside", 4, 1500)}
          {ideas.length > 1 && (
            <Button size="sm" variant="secondary" onClick={nextIdea}>
              {t.anotherMessage}
            </Button>
          )}
          {area("sign", "inside", 2, 200)}
          <MoreOptions c={c}>
            <div className="space-y-3">
              {area("left", "inside", 3, 800, t.leftHint)}
              {area("back", "back", 1, 160, t.backHint)}
              <Segmented<"start" | "center"> size="sm" label={t.align} showLabel value={doc.align} onChange={(align) => (set({ align }), setView("inside"))} options={[{ value: "center", label: t.alignCenter }, { value: "start", label: t.alignStart }]} />
              <Check label={t.corner} v={doc.corner} set={(corner) => (set({ corner }), setView("inside"))} />
              <Check label={t.tint} v={doc.tint} set={(tint) => (set({ tint }), setView("inside"))} />
            </div>
          </MoreOptions>
        </div>
      </InspectorSection>
      <InspectorSection label={t.photo}>
        <PhotoFields t={t} c={c} v={doc} set={(p, history) => (set(p, history), setView("front"))} pick={pick} />
      </InspectorSection>
      <InspectorSection label={t.design}>
        <div className="space-y-4">
          <PresetGallery<Layout> label={t.layout} columns={3} captions value={doc.layout} items={LAYOUTS.map((l) => ({ value: l, label: t[`layout_${l}`], src: thumbs[`l_${l}`] }))} onPick={(layout) => (set({ layout }), setView("front"))} />
          <Select containerClassName="w-full" className="w-full" label={t.art} size="sm" value={doc.art} onChange={(v) => (set({ art: v as ArtId }), setView("front"))} options={ARTS.map((a) => ({ value: a, label: t[`art_${a}`] }))} />
          <div>
            <span className="label">{t.colors}</span>
            <SwatchRow<PaletteId> label={t.colors} value={doc.palette} onChange={(palette) => set({ palette, bg: "", ink: "" })} options={PALETTES.map((p) => ({ value: p.id, label: t[`pal_${p.id}`], color: `linear-gradient(135deg, ${p.bg} 50%, ${p.a[0]} 50%)` }))} />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <ColorField size="compact" label={t.bgColor} value={colors.bg} onChange={(bg) => set({ bg }, false)} />
            <ColorField size="compact" label={t.textColor} value={colors.ink} onChange={(ink) => set({ ink }, false)} />
          </div>
          <Select containerClassName="w-full" className="w-full" label={t.fontFront} size="sm" value={doc.font} onChange={(v) => set({ font: v as FontId })} options={fontOptions} />
          <Select containerClassName="w-full" className="w-full" label={t.fontInside} size="sm" value={doc.body} onChange={(v) => (set({ body: v as FontId }), setView("inside"))} options={fontOptions} />
          <Slider label={t.textSize} thumbLabel={t.textSize} min={50} max={150} step={5} value={doc.scale} formatValue={(v) => `${v}%`} onChange={(scale) => set({ scale }, false)} />
        </div>
      </InspectorSection>
      <InspectorSection label={t.sizeTitle}>
        <div className="space-y-4">
          <Segmented<PaperId> size="sm" label={t.paper} showLabel value={doc.paper} onChange={(paper) => set({ paper })} options={[{ value: "a4", label: "A4" }, { value: "letter", label: "US Letter" }]} />
          <Select containerClassName="w-full" className="w-full" label={t.cardSize} size="sm" value={doc.size} onChange={(v) => set({ size: v as SizeId })} options={SIZES.map((s) => ({ value: s, label: `${t[`size_${s}`]} (${dim(s)})` }))} />
          <InspectorHint>{doc.size === "quarter" ? t.hint_quarter : cut ? t.hint_cut : t.hint_half}</InspectorHint>
        </div>
      </InspectorSection>
      <div className="z-10 -mx-4 -mb-4 space-y-2 border-t border-border bg-surface-card p-4 md:sticky md:-bottom-5 md:-mx-5 md:-mb-5 md:px-5">
        <Button variant="primary" className="w-full gap-1.5" isLoading={busy === "sheets"} onClick={() => run("sheets")}>
          <FileText size={16} aria-hidden="true" />
          {t.savePdf}
        </Button>
        <div className="grid grid-cols-2 gap-2">
          <Button size="sm" variant="secondary" className="gap-1.5" isLoading={busy === "print"} onClick={() => run("print")}>
            <Print size={15} aria-hidden="true" />
            {t.print}
          </Button>
          <Button size="sm" variant="secondary" className="gap-1.5" isLoading={busy === "png"} aria-label={t.savePng} title={t.savePng} onClick={() => run("png")}>
            <ImageIcon size={15} aria-hidden="true" />
            PNG
          </Button>
        </div>
        <Button size="sm" variant="ghost" className="w-full" isLoading={busy === "shop"} onClick={() => run("shop")}>
          {t.saveShop}
        </Button>
      </div>
    </>
  );

  return (
    <div className="space-y-4">
      {input(t.addPhoto)}
      <EditorLayout canvas={canvas} toolbar={toolbar} inspector={inspector} inspectorLabel={t.settings} />
      <ErrorText msg={err || (bad && t.photoErr)} />
      <DataBar
        t={t}
        c={c}
        status={status}
        onImport={(txt) => {
          const d = parseCard(JSON.parse(txt));
          if (!d) return t.importBad;
          // The photo itself is not in the backup file.
          setDoc({ ...d, photo: d.photo === doc.photo ? d.photo : "" });
          return null;
        }}
        exports={[{ label: t.backup, run: () => download(JSON.stringify({ app: "nifkit-greeting-card", ...doc }, null, 2), `${base}.json`, "application/json") }]}
      />
    </div>
  );
}
