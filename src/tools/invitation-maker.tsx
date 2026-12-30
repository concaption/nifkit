"use client";
// Invitation maker: date, place and RSVP on a picture for chats and stories, or on paper with several per sheet. Also
// a calendar file, the same invitation as text, and one copy per guest. Everything stays in this browser.
import { useCallback, useEffect, useMemo, useState } from "react";
import { Calendar, Download, FileText, ImagePlus, Print, Redo, Shuffle, Undo } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { DatePicker, TimePicker } from "@/components/ui/DatePicker";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Slider } from "@/components/ui/Slider";
import { Textarea } from "@/components/ui/Textarea";
import { intlLocale } from "@/lib/i18n";
import { ColorField, CopyButton, EditorLayout, ErrorText, InspectorSection, Segmented, download, fmt, fmtCount, type ToolProps } from "./kit";
import { CanvasToolbar, InspectorHint, PresetGallery, SwatchRow, ToolbarButton, ToolbarDivider } from "./kit-inspector";
import { canvasToBlob, zipBlobs } from "./_image-3/img";
import { DataBar } from "./_tk-productivity/BoardBar";
import { printHtml, useLocalDoc } from "./_tk-productivity/store";
import { ARTS, type ArtId } from "./_occasions/cardart";
import { FONTS, MAX_NAMES, NAME, PALETTES, inkOf, type FontId, type PaletteId, type PaperId } from "./_occasions/card";
import { MM } from "./_occasions/export";
import { FONT_NAMES, loadFace } from "./_occasions/faces";
import { KINDS, LAYOUTS, SIZES, SIZE_IDS, cleanLink, drawInvite, guests, inviteIcs, linesFor, message, newInvite, onSheet, parseInvite, switchKind, type InviteDoc, type Kind, type Layout, type Lines, type Qr, type SizeId } from "./_occasions/invite";
import { Paper, paint, type Draw } from "./_occasions/paper";
import { PhotoFields, usePhoto } from "./_occasions/photo";

/** The Saturday at least two weeks from now. */
function soon() {
  const d = new Date();
  d.setDate(d.getDate() + 14 + ((6 - ((d.getDay() + 14) % 7) + 7) % 7));
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
const loadAll = (d: InviteDoc, l: Lines) => Promise.all([loadFace(d.font, l.title), loadFace(d.body, Object.values(l).join(" ").replace(l.title, ""))]).then((x) => x.some(Boolean));

export default function InvitationMaker({ t, c }: ToolProps) {
  const { doc, setDoc, status, ready, undo, redo, canUndo, canRedo, checkpoint } = useLocalDoc<InviteDoc>("nifkit:invitation", () => newInvite(t, soon()), parseInvite);
  const [locale, setLocale] = useState("en");
  const [fonts, setFonts] = useState(0);
  const [qr, setQr] = useState<Qr>(null);
  const [thumbs, setThumbs] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  useEffect(() => setLocale(intlLocale(document.documentElement.lang) || "en"), []);
  const set = useCallback((p: Partial<InviteDoc>, history = true) => setDoc((d) => ({ ...d, ...p }), history), [setDoc]);
  const { photo, bad, input, pick } = usePhoto("iv-", doc.photo, ready, (id) => set({ photo: id, zoom: 1, px: 0.5, py: 0.5 }));

  const names = useMemo(() => guests(doc.names), [doc.names]);
  const lines = useMemo(() => linesFor(doc, names[0] ?? "", t, locale), [doc, names, t, locale]);
  const [w, h, unit] = SIZES[doc.size];
  const paper = unit === "mm";
  const sheet = useMemo(() => (paper ? onSheet(doc.size, doc.paper) : null), [paper, doc.size, doc.paper]);

  useEffect(() => {
    let live = true;
    loadAll(doc, lines).then((fresh) => fresh && live && setFonts((n) => n + 1));
    return () => {
      live = false;
    };
  }, [doc, lines]);

  const link = cleanLink(doc.link);
  useEffect(() => {
    let live = true;
    if (!link) return setQr(null);
    import("qrcode")
      .then((Q) => {
        const m = (Q.default ?? Q).create(link, { errorCorrectionLevel: "M" }).modules;
        if (live) setQr({ size: m.size, data: m.data });
      })
      .catch(() => live && setQr(null));
    return () => {
      live = false;
    };
  }, [link]);

  // Little pictures of every kind and layout.
  useEffect(() => {
    let live = true;
    const id = window.setTimeout(async () => {
      const plain = (l: Lines): Lines => ({ ...l, dear: "", host: "", place: "", address: "", note: "", rsvp: "", scan: "", time: "", intro: "" });
      const all = KINDS.map((k) => {
        const d = newInvite(t, "", k);
        return { d, l: plain(linesFor(d, "", t, locale)) };
      });
      await Promise.all(all.map(({ d, l }) => loadAll(d, l)));
      if (!live) return;
      const shot = (d: InviteDoc, l: Lines, pic: typeof photo) => paint(100, 100, 1.9, (g, k) => drawInvite(g, { ...d, scale: 150 }, l, 100 * k, 100 * k, pic, null)).toDataURL("image/png");
      const out: Record<string, string> = {};
      for (const { d, l } of all) out[`k_${d.kind}`] = shot(d, l, null);
      for (const x of LAYOUTS) out[`l_${x}`] = shot({ ...doc, layout: x, shape: doc.shape === "full" ? "rounded" : doc.shape }, plain({ ...lines, date: "" }), photo);
      setThumbs(out);
    }, 250);
    return () => {
      live = false;
      window.clearTimeout(id);
    };
  }, [t, locale, doc.art, doc.palette, doc.bg, doc.ink, doc.font, doc.shape, photo, fonts]); // eslint-disable-line react-hooks/exhaustive-deps

  const draw = useCallback<Draw>((g, k) => drawInvite(g, doc, lines, w * k, h * k, photo, qr), [doc, lines, w, h, photo, qr, fonts]); // eslint-disable-line react-hooks/exhaustive-deps

  const base = `invitation-${doc.kind}`;
  const people = names.length ? names : [""];
  const shotFor = (name: string, k: number) => paint(w, h, k, (g, q) => drawInvite(g, doc, linesFor(doc, name, t, locale), w * q, h * q, photo, qr));
  const free = (cv: HTMLCanvasElement, type: string) =>
    canvasToBlob(cv, type, 0.93).then((b) => {
      // Give the memory back at once: a guest list makes many large pictures.
      cv.width = cv.height = 0;
      return b;
    });
  /** Sheets with as many copies as fit: one per guest, or the same one repeated. */
  const pages = async () => {
    const s = sheet!;
    const per = s.spots.length;
    const list = names.length ? names : Array.from({ length: per }, () => "");
    const k = 300 / 25.4;
    const out: Blob[] = [];
    for (let i = 0; i < list.length; i += per) {
      const group = list.slice(i, i + per);
      const cv = paint(s.w, s.h, k, (g, q) => {
        g.fillStyle = "#ffffff";
        g.fillRect(0, 0, s.w * q, s.h * q);
        g.strokeStyle = "#8a8a8a";
        g.lineWidth = 0.2 * q;
        group.forEach((name, j) => {
          const { x, y } = s.spots[j];
          g.save();
          g.translate(x * q, y * q);
          drawInvite(g, doc, linesFor(doc, name, t, locale), w * q, h * q, photo, qr);
          // A hairline to cut along.
          g.strokeRect(0, 0, w * q, h * q);
          g.restore();
        });
      });
      out.push(await free(cv, "image/jpeg"));
    }
    return out;
  };

  const run = async (kind: "png" | "pdf" | "print") => {
    setBusy(kind);
    setErr("");
    try {
      await loadAll(doc, { ...lines, dear: `${lines.dear} ${doc.names}` });
      if (kind === "png") {
        const k = paper ? 300 / 25.4 : 1;
        if (people.length === 1) return download(await free(shotFor(people[0], k), "image/png"), `${base}.png`, "image/png");
        const files: { name: string; blob: Blob }[] = [];
        for (const [i, n] of people.entries()) files.push({ name: `${String(i + 1).padStart(2, "0")}-${n.replace(/[\\/:*?"<>|]+/g, " ").trim() || "guest"}.png`, blob: await free(shotFor(n, k), "image/png") });
        return download(await zipBlobs(files), `${base}.zip`, "application/zip");
      }
      const imgs = await pages();
      const s = sheet!;
      if (kind === "print") {
        const urls = imgs.map((b) => URL.createObjectURL(b));
        printHtml(`<!doctype html><title>${base}</title><style>@page{size:${doc.paper === "letter" ? "letter" : "A4"} ${s.w > s.h ? "landscape" : "portrait"};margin:0}body{margin:0}img{display:block;width:100vw;height:auto;break-after:page}img:last-child{break-after:auto}</style>${urls.map((x) => `<img src="${x}" alt="">`).join("")}`);
        setTimeout(() => urls.forEach((x) => URL.revokeObjectURL(x)), 120_000);
        return;
      }
      const { PDFDocument } = await import("pdf-lib");
      const pdf = await PDFDocument.create();
      for (const b of imgs) {
        const img = await pdf.embedJpg(new Uint8Array(await b.arrayBuffer()));
        pdf.addPage([s.w * MM, s.h * MM]).drawImage(img, { x: 0, y: 0, width: s.w * MM, height: s.h * MM });
      }
      download(new Blob([(await pdf.save()) as BlobPart], { type: "application/pdf" }), `${base}.pdf`, "application/pdf");
    } catch {
      setErr(t.saveErr);
    } finally {
      setBusy("");
    }
  };

  const field = (k: "dear" | "intro" | "title" | "host" | "place" | "address" | "note" | "rsvp" | "link", max: number, placeholder = "", rows = 1) => (
    <div>
      <label className="label" htmlFor={`iv-${k}`}>
        {t[`f_${k}`]}
      </label>
      {rows > 1 ? (
        <Textarea id={`iv-${k}`} rows={rows} dir="auto" maxLength={max} placeholder={placeholder} value={doc[k]} onFocus={checkpoint} onChange={(e) => set({ [k]: e.target.value }, false)} />
      ) : (
        <Input id={`iv-${k}`} dir="auto" maxLength={max} placeholder={placeholder} value={doc[k]} onFocus={checkpoint} onChange={(e) => set({ [k]: e.target.value }, false)} />
      )}
    </div>
  );
  const colors = inkOf(doc);
  const fontOptions = FONTS.map((f) => ({ value: f, label: FONT_NAMES[f] }));

  const canvas = (
    <div className="flex h-full w-full min-w-0 items-center justify-center [container-type:size]">
      <Paper w={w} h={h} draw={draw} label={fmt(t.previewAlt, { kind: t[`kind_${doc.kind}`] })} className="block shadow-card" style={{ width: `min(100cqw, calc(100cqh * ${w / h}))`, aspectRatio: `${w} / ${h}` }} />
    </div>
  );
  const toolbar = (
    <CanvasToolbar label={t.tools}>
      <ToolbarButton label={doc.photo ? t.replacePhoto : t.addPhoto} onClick={pick}>
        <ImagePlus />
      </ToolbarButton>
      <ToolbarButton label={t.shuffle} disabled={doc.art === "none" && !doc.photo} onClick={() => set({ seed: doc.seed + 1 })}>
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

  const inspector = (
    <>
      <InspectorSection label={t.kind}>
        <PresetGallery<Kind> label={t.kind} columns={3} captions value={doc.kind} items={KINDS.map((k) => ({ value: k, label: t[`kind_${k}`], src: thumbs[`k_${k}`] }))} onPick={(k) => setDoc((d) => switchKind(d, k, t))} />
      </InspectorSection>
      <InspectorSection label={t.details}>
        <div className="space-y-3">
          {field("title", 120, "", 2)}
          <DatePicker clearable label={t.date} value={doc.date} onChange={(v) => set({ date: v || "" })} />
          <div className="grid grid-cols-2 gap-2">
            <TimePicker clearable label={t.start} step={5} value={doc.time} onChange={(time) => set({ time: time || "" })} />
            <TimePicker clearable label={t.end} step={5} value={doc.end} onChange={(end) => set({ end: end || "" })} />
          </div>
          {field("place", 120, t.placeHint)}
          {field("address", 200, t.optional)}
        </div>
      </InspectorSection>
      <InspectorSection label={t.reply}>
        <div className="space-y-3">
          <DatePicker clearable label={t.rsvpBy} value={doc.rsvpBy} onChange={(v) => set({ rsvpBy: v || "" })} />
          {field("rsvp", 160, t.rsvpHint)}
          {field("link", 600, "https://")}
          <InspectorHint>{t.linkHint}</InspectorHint>
        </div>
      </InspectorSection>
      <InspectorSection label={t.words}>
        <div className="space-y-3">
          {field("intro", 200, t.optional)}
          {field("host", 160, t.optional)}
          {field("note", 400, t.noteHint, 2)}
        </div>
      </InspectorSection>
      <InspectorSection label={t.guestTitle} defaultOpen={doc.names !== ""}>
        <div className="space-y-3">
          <div>
            <label className="label" htmlFor="iv-names">
              {t.names}
            </label>
            <Textarea id="iv-names" rows={3} dir="auto" maxLength={3000} placeholder={t.namesPlaceholder} value={doc.names} onFocus={checkpoint} onChange={(e) => set({ names: e.target.value }, false)} />
            <p className="mt-1 text-xs text-text-tertiary">{names.length > 1 ? fmtCount(t, "copies", names.length) : fmt(t.namesHint, { max: MAX_NAMES })}</p>
          </div>
          {field("dear", 120)}
          {doc.dear.includes(NAME) && !names.length && <InspectorHint>{fmt(t.dearHint, { tag: NAME })}</InspectorHint>}
        </div>
      </InspectorSection>
      <InspectorSection label={t.photo}>
        <PhotoFields t={t} c={c} v={doc} set={set} pick={pick} />
      </InspectorSection>
      <InspectorSection label={t.design}>
        <div className="space-y-4">
          <PresetGallery<Layout> label={t.layout} columns={4} captions value={doc.layout} items={LAYOUTS.map((l) => ({ value: l, label: t[`layout_${l}`], src: thumbs[`l_${l}`] }))} onPick={(layout) => set({ layout })} />
          <Select containerClassName="w-full" className="w-full" label={t.art} size="sm" value={doc.art} onChange={(v) => set({ art: v as ArtId })} options={ARTS.map((a) => ({ value: a, label: t[`art_${a}`] }))} />
          <div>
            <span className="label">{t.colors}</span>
            <SwatchRow<PaletteId> label={t.colors} value={doc.palette} onChange={(palette) => set({ palette, bg: "", ink: "" })} options={PALETTES.map((p) => ({ value: p.id, label: t[`pal_${p.id}`], color: `linear-gradient(135deg, ${p.bg} 50%, ${p.a[0]} 50%)` }))} />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <ColorField size="compact" label={t.bgColor} value={colors.bg} onChange={(bg) => set({ bg }, false)} />
            <ColorField size="compact" label={t.textColor} value={colors.ink} onChange={(ink) => set({ ink }, false)} />
          </div>
          <Select containerClassName="w-full" className="w-full" label={t.fontTitle} size="sm" value={doc.font} onChange={(v) => set({ font: v as FontId })} options={fontOptions} />
          <Select containerClassName="w-full" className="w-full" label={t.fontBody} size="sm" value={doc.body} onChange={(v) => set({ body: v as FontId })} options={fontOptions} />
          <Slider label={t.textSize} thumbLabel={t.textSize} min={50} max={150} step={5} value={doc.scale} formatValue={(v) => `${v}%`} onChange={(scale) => set({ scale }, false)} />
        </div>
      </InspectorSection>
      <InspectorSection label={t.sizeTitle}>
        <div className="space-y-4">
          <Select containerClassName="w-full" className="w-full" label={t.size} size="sm" value={doc.size} onChange={(v) => set({ size: v as SizeId })} options={SIZE_IDS.map((s) => ({ value: s, label: t[`size_${s}`] }))} />
          {paper && (
            <>
              <Segmented<PaperId> size="sm" label={t.paper} showLabel value={doc.paper} onChange={(x) => set({ paper: x })} options={[{ value: "a4", label: "A4" }, { value: "letter", label: "US Letter" }]} />
              <InspectorHint>{fmtCount(t, "perSheet", sheet!.spots.length)}</InspectorHint>
            </>
          )}
        </div>
      </InspectorSection>
      <div className="z-10 -mx-4 -mb-4 space-y-2 border-t border-border bg-surface-card p-4 md:sticky md:-bottom-5 md:-mx-5 md:-mb-5 md:px-5">
        <Button variant="primary" className="w-full gap-1.5" isLoading={busy === (paper ? "pdf" : "png")} onClick={() => run(paper ? "pdf" : "png")}>
          {paper ? <FileText size={16} aria-hidden="true" /> : <Download size={16} aria-hidden="true" />}
          {paper ? t.savePdf : people.length > 1 ? t.saveZip : t.savePng}
        </Button>
        {paper && (
          <div className="grid grid-cols-2 gap-2">
            <Button size="sm" variant="secondary" className="gap-1.5" isLoading={busy === "print"} onClick={() => run("print")}>
              <Print size={15} aria-hidden="true" />
              {t.print}
            </Button>
            <Button size="sm" variant="secondary" isLoading={busy === "png"} onClick={() => run("png")}>
              {people.length > 1 ? "PNG (ZIP)" : "PNG"}
            </Button>
          </div>
        )}
        <div className="grid grid-cols-2 gap-2">
          <CopyButton c={c} text={message(lines, doc.link)} label={t.copyText} className="w-full" />
          <Button size="sm" variant="secondary" className="gap-1.5" disabled={!doc.date} onClick={() => download(inviteIcs(doc, linesFor(doc, "", t, locale), `${new Date().toISOString().replace(/[-:]/g, "").slice(0, 15)}Z`, Date.now().toString(36)), `${base}.ics`, "text/calendar;charset=utf-8")}>
            <Calendar size={15} aria-hidden="true" />
            {t.calendar}
          </Button>
        </div>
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
          const d = parseInvite(JSON.parse(txt));
          if (!d) return t.importBad;
          // The photo itself is not in the backup file.
          setDoc({ ...d, photo: d.photo === doc.photo ? d.photo : "" });
          return null;
        }}
        exports={[{ label: t.backup, run: () => download(JSON.stringify({ app: "nifkit-invitation", ...doc }, null, 2), `${base}.json`, "application/json") }]}
      />
    </div>
  );
}
