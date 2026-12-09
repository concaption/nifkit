"use client";
import { useState } from "react";
import { Download, MousePointer, Search, Square, Trash2, Undo2 } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Check, ErrorText, MoreOptions, Segmented, baseName, fmt, type ToolProps, useResultCard } from "./kit";
import { openPdfLib, pdfBlob } from "./_pdf/core";
import { stripMetadata } from "./_pdf/meta";
import { OverlayPage, OverlayShell, burnRedactions, oid, useObjects, type Geom, type Obj } from "./_pdf/overlay";
import { usePdfjs } from "./_pdf/pages";
import { PdfInput, usePdfFile } from "./_pdf/PdfFile";
import { findOnPage } from "./_pdf/text";

const PRESETS: Record<string, RegExp> = {
  email: /[\w.+-]+@[\w-]+(\.[\w-]+)+/,
  phone: /\+?\d[\d\s().-]{6,}\d/,
  url: /(https?:\/\/|www\.)\S+/,
  card: /\b(?:\d[ -]?){13,19}\b/,
  date: /\b\d{1,4}[./-]\d{1,2}[./-]\d{1,4}\b/,
  number: /\b\d{4,}\b/,
};

export default function PdfRedact({ t, c }: ToolProps) {
  const pdf = usePdfFile();
  const res = useResultCard(c, [pdf.version]);
  const { doc } = usePdfjs(pdf.bytes);
  const o = useObjects();
  const [page, setPage] = useState(0);
  const [tool, setTool] = useState<"draw" | "select">("draw");
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState<"text" | "regex">("text");
  const [matchCase, setMatchCase] = useState(false);
  const [found, setFound] = useState<string | null>(null);
  const [color, setColor] = useState("#000000");
  const [dpi, setDpi] = useState("200");
  const [allPages, setAllPages] = useState(false);
  const [meta, setMeta] = useState(true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const box = (page: number, r: { x: number; y: number; w: number; h: number }): Obj => ({ id: oid(), page, kind: "rect", role: "redact", x: r.x - 1, y: r.y - 1, w: r.w + 2, h: r.h + 2, fill: color, opacity: 0.85 });

  const search = async (preset = "") => {
    if (!doc) return;
    setErr("");
    let q: string | RegExp;
    try {
      q = preset ? PRESETS[preset] : kind === "regex" ? new RegExp(query, matchCase ? "g" : "gi") : query;
    } catch {
      return setErr(t.badRegex);
    }
    if (!preset && !query.trim()) return;
    setBusy(true);
    const add: Obj[] = [];
    for (let i = 1; i <= doc.numPages; i++) for (const m of await findOnPage(doc, i, q, matchCase)) m.rects.forEach((r) => add.push(box(i - 1, r)));
    o.setObjs((x) => [...x, ...add]);
    setFound(fmt(t.foundCount, { n: add.length }));
    setBusy(false);
  };
  const create = (g: Geom) => (g.w > 2 && g.h > 2 ? box(page, { x: g.x + 1, y: g.y + 1, w: g.w - 2, h: g.h - 2 }) : null);

  const apply = async () => {
    if (!pdf.bytes || !pdf.file || !doc) return;
    setBusy(true);
    setErr("");
    try {
      const d = await openPdfLib(pdf.bytes);
      await burnRedactions(d, doc, o.objs, { dpi: +dpi, color, pages: allPages ? Array.from({ length: pdf.pages }, (_, i) => i) : undefined });
      if (meta) await stripMetadata(d);
      res.show(pdfBlob(await d.save({ useObjectStreams: true })), `${baseName(pdf.file.name)}-redacted.pdf`);
    } catch {
      setErr(t.failed);
    }
    setBusy(false);
  };
  const pagesWith = new Set(o.objs.map((x) => x.page)).size;

  return (
    <div className="space-y-4">
      <PdfInput pdf={pdf} t={t} c={c} />
      {doc && pdf.ready && (
        <>
          <form
            className="panel flex flex-wrap items-end gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              search();
            }}
          >
            <div className="min-w-52 flex-1">
              <Input label={t.searchFor} placeholder={t.searchPlaceholder} value={query} dir="auto" onChange={(e) => setQuery(e.target.value)} className={kind === "regex" ? "font-mono" : undefined} />
            </div>
            <Button type="submit" variant="secondary" className="gap-1.5" isLoading={busy} disabled={!query.trim()}>
              <Search size={15} aria-hidden="true" />
              {t.markAll}
            </Button>
            <div className="flex w-full flex-wrap items-center gap-1.5">
              <span className="me-1 text-xs text-text-tertiary">{t.quickFind}</span>
              {(["email", "phone", "url", "card", "date", "number"] as const).map((k) => (
                <Button key={k} type="button" size="sm" variant="secondary" disabled={busy} onClick={() => search(k)}>
                  {t[`preset${k[0].toUpperCase()}${k.slice(1)}`]}
                </Button>
              ))}
            </div>
            <MoreOptions c={c} className="w-full">
              <Segmented
                label={t.searchType}
                showLabel
                value={kind}
                onChange={setKind}
                options={[
                  { value: "text", label: t.plainText },
                  { value: "regex", label: t.regex },
                ]}
              />
              <Check label={t.matchCase} v={matchCase} set={setMatchCase} />
            </MoreOptions>
            {found && <span className="w-full text-sm text-text-secondary">{found}</span>}
          </form>
          <OverlayShell
            page={page}
            setPage={(n) => (setPage(n), o.setSelected(null))}
            total={pdf.pages}
            t={t}
            selected={o.selected}
            onDelete={() => o.remove()}
            onDeselect={() => o.setSelected(null)}
            side={
              <div className="panel space-y-3">
                <div className="flex gap-1">
                  <IconButton label={t.drawBox} variant="secondary" active={tool === "draw"} aria-pressed={tool === "draw"} onClick={() => setTool("draw")}>
                    <Square aria-hidden="true" />
                  </IconButton>
                  <IconButton label={t.toolSelect} variant="secondary" active={tool === "select"} aria-pressed={tool === "select"} onClick={() => setTool("select")}>
                    <MousePointer aria-hidden="true" />
                  </IconButton>
                  <IconButton label={t.undo} variant="secondary" disabled={!o.canUndo} onClick={o.undo}>
                    <Undo2 aria-hidden="true" />
                  </IconButton>
                  <IconButton label={c.remove} variant="secondary" disabled={!o.selected} onClick={() => o.remove()}>
                    <Trash2 aria-hidden="true" />
                  </IconButton>
                </div>
                <p className="text-sm text-text-secondary">{t.hint}</p>
                <p className="text-sm font-medium text-text-primary tabular-nums">{fmt(t.boxCount, { n: o.objs.length, pages: pagesWith })}</p>
                <Button size="sm" variant="ghost" disabled={!o.objs.length} onClick={o.clear}>
                  {t.clearAll}
                </Button>
                <div className="space-y-3 border-t border-border pt-3">
                  <div>
                    <span className="label">{t.boxColor}</span>
                    <Segmented
                      label={t.boxColor}
                      value={color}
                      onChange={(v) => {
                        setColor(v);
                        o.setObjs((x) => x.map((b) => ({ ...b, fill: v })), false);
                      }}
                      options={[
                        { value: "#000000", label: t.black },
                        { value: "#ffffff", label: t.white },
                      ]}
                    />
                  </div>
                  <MoreOptions c={c}>
                    <Select label={t.quality} value={dpi} onChange={setDpi} containerClassName="w-full" options={["150", "200", "300"].map((d) => ({ value: d, label: `${d} DPI` }))} />
                    <Check label={t.flattenAll} v={allPages} set={setAllPages} />
                    <Check label={t.stripMeta} v={meta} set={setMeta} />
                  </MoreOptions>
                  <p className="text-xs text-text-tertiary">{t.secureNote}</p>
                  <Button className="w-full gap-1.5" isLoading={busy} disabled={!o.objs.length && !allPages} onClick={apply}>
                    <Download size={16} aria-hidden="true" />
                    {t.apply}
                  </Button>
                </div>
              </div>
            }
          >
            <OverlayPage doc={doc} page={page} objs={o.objs.filter((x) => x.page === page)} selected={o.selected} onSelect={o.setSelected} onChange={o.change} onAdd={o.add} mode={tool === "draw" ? "drag" : "select"} create={create} preview={{ fill: color, opacity: 0.6, color }} />
          </OverlayShell>
          <ErrorText msg={err} />
          {res.card}
        </>
      )}
    </div>
  );
}
