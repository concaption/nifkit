"use client";
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { NumberField } from "@/components/ui/NumberField";
import { ArrowDown, ArrowUp, Download, Trash2 } from "@/components/icons";
import { Check, DownloadButton, FileDrop, Segmented, Stat, Stats, baseName, formatBytes, fmt, type ToolProps } from "./kit";
import { CHECKER, CodeOut, canvasBlob, fileBitmap, useObjectUrl } from "./_design/ui";
import { saveBlob } from "./_design/b-img";
import { sampleIcons } from "./_design/sample";

type Layout = "row" | "column" | "grid";
type Item = { id: number; name: string; bmp: ImageBitmap };
type Frame = { name: string; x: number; y: number; w: number; h: number };
let uid = 0;
const slug = (s: string) => baseName(s).toLowerCase().replace(/[^a-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "") || "sprite";

export default function SpriteSheetGenerator({ t, c }: ToolProps) {
  const [items, setItems] = useState<Item[]>([]);
  const [layout, setLayout] = useState<Layout>("grid");
  const [cols, setCols] = useState(4);
  const [pad, setPad] = useState(2);
  const [uniform, setUniform] = useState(true);
  const [prefix, setPrefix] = useState("sprite");
  const [sheet, setSheet] = useState<Blob | null>(null);
  const [busy, setBusy] = useState(false);
  const url = useObjectUrl(sheet);

  const add = async (files: File[]) => {
    const loaded: Item[] = [];
    const used = new Set(items.map((i) => i.name));
    for (const f of files) {
      try {
        let n = slug(f.name), k = 2;
        while (used.has(n)) n = `${slug(f.name)}-${k++}`;
        used.add(n);
        loaded.push({ id: ++uid, name: n, bmp: await fileBitmap(f) });
      } catch {
        /* skip unreadable */
      }
    }
    setItems((l) => [...l, ...loaded]);
  };

  const { frames, W, H } = useMemo(() => {
    const cw = Math.max(0, ...items.map((i) => i.bmp.width)), ch = Math.max(0, ...items.map((i) => i.bmp.height));
    const n = layout === "row" ? items.length : layout === "column" ? 1 : Math.max(1, cols);
    const frames: Frame[] = [];
    let x = pad, y = pad, rowH = 0, W = 0, H = 0;
    items.forEach((it, i) => {
      if (i && i % n === 0) {
        x = pad;
        y += rowH + pad;
        rowH = 0;
      }
      const w = it.bmp.width, h = it.bmp.height;
      const cellW = uniform ? cw : w, cellH = uniform ? ch : h;
      const fx = x + (uniform ? Math.floor((cw - w) / 2) : 0), fy = y + (uniform ? Math.floor((ch - h) / 2) : 0);
      frames.push({ name: it.name, x: fx, y: fy, w, h });
      x += cellW + pad;
      rowH = Math.max(rowH, cellH);
      W = Math.max(W, x);
      H = Math.max(H, y + rowH + pad);
    });
    return { frames, W, H };
  }, [items, layout, cols, pad, uniform]);

  useEffect(() => {
    if (!items.length) return setSheet(null);
    let live = true;
    const id = setTimeout(async () => {
      const cv = document.createElement("canvas");
      cv.width = Math.max(1, W);
      cv.height = Math.max(1, H);
      const ctx = cv.getContext("2d")!;
      items.forEach((it, i) => ctx.drawImage(it.bmp, frames[i].x, frames[i].y));
      const b = await canvasBlob(cv);
      if (live) setSheet(b);
    }, 80);
    return () => {
      live = false;
      clearTimeout(id);
    };
  }, [items, frames, W, H]);

  const p = slug(prefix);
  const css = items.length
    ? `.${p} {\n  display: inline-block;\n  background-image: url("${p}.png");\n  background-repeat: no-repeat;\n}\n` +
      frames.map((f) => `.${p}-${f.name} {\n  width: ${f.w}px;\n  height: ${f.h}px;\n  background-position: ${f.x ? -f.x + "px" : 0} ${f.y ? -f.y + "px" : 0};\n}`).join("\n")
    : "";
  const json = items.length
    ? JSON.stringify(
        {
          frames: Object.fromEntries(frames.map((f) => [f.name, { frame: { x: f.x, y: f.y, w: f.w, h: f.h }, rotated: false, trimmed: false, spriteSourceSize: { x: 0, y: 0, w: f.w, h: f.h }, sourceSize: { w: f.w, h: f.h } }])),
          meta: { image: `${p}.png`, format: "RGBA8888", size: { w: W, h: H }, scale: "1" },
        },
        null,
        2,
      )
    : "";
  const move = (i: number, d: number) => setItems((l) => {
    const n = [...l];
    const j = i + d;
    if (j < 0 || j >= n.length) return l;
    [n[i], n[j]] = [n[j], n[i]];
    return n;
  });

  return (
    <div className="space-y-4">
      <FileDrop multiple compact={items.length > 0} accept="image/*" c={c} hint={t.dropHint} onFiles={add} sample={items.length === 0 ? () => sampleIcons() : undefined} sampleLabel={t.trySample} />
      {items.length > 0 && (
        <>
          <div className="panel flex flex-wrap items-end gap-4">
            <div>
              <span className="label">{t.layout}</span>
              <Segmented<Layout> label={t.layout} value={layout} onChange={setLayout} options={[{ value: "row", label: t.row }, { value: "column", label: t.column }, { value: "grid", label: t.grid }]} />
            </div>
            {layout === "grid" && <NumberField className="w-32" label={t.columns} value={cols} min={1} max={64} onChange={(v) => setCols(v ?? 1)} />}
            <NumberField className="w-32" label={t.padding} value={pad} min={0} max={128} suffix="px" onChange={(v) => setPad(v ?? 0)} />
            <Check label={t.uniform} v={uniform} set={setUniform} />
            <div className="w-40">
              <Input label={t.prefix} value={prefix} onChange={(e) => setPrefix(e.target.value)} dir="ltr" />
            </div>
          </div>
          <Stats>
            <Stat label={t.images} value={items.length} />
            <Stat label={t.sheetSize} value={`${W} x ${H}`} />
            <Stat label={t.fileSize} value={sheet ? formatBytes(sheet.size) : "-"} />
          </Stats>
          <div className="grid gap-4 lg:grid-cols-[300px_1fr]">
            <div className="panel max-h-[480px] space-y-1 overflow-auto p-2">
              {items.map((it, i) => (
                <div key={it.id} className="flex items-center gap-2 rounded-lg px-2 py-1 hover:bg-surface-section">
                  <span className="min-w-0 flex-1 truncate font-mono text-xs text-text-primary" dir="ltr">
                    {it.name} <span className="text-text-tertiary">{it.bmp.width}x{it.bmp.height}</span>
                  </span>
                  <IconButton size="sm" label={c.moveUp} disabled={!i} onClick={() => move(i, -1)}>
                    <ArrowUp size={14} />
                  </IconButton>
                  <IconButton size="sm" label={c.moveDown} disabled={i === items.length - 1} onClick={() => move(i, 1)}>
                    <ArrowDown size={14} />
                  </IconButton>
                  <IconButton size="sm" variant="danger" label={c.remove} onClick={() => setItems((l) => l.filter((x) => x.id !== it.id))}>
                    <Trash2 size={14} />
                  </IconButton>
                </div>
              ))}
              <Button type="button" size="sm" variant="ghost" className="w-full" onClick={() => setItems([])}>
                {c.clear}
              </Button>
            </div>
            <div className="min-w-0 space-y-2">
              <div className="max-h-[480px] overflow-auto rounded-2xl border border-border p-2" style={CHECKER}>
                {url && <img src={url} alt={t.sheet} style={{ width: W, height: H, maxWidth: "none" }} />}
              </div>
              <div className="flex flex-wrap gap-2">
                <DownloadButton data={sheet} filename={`${p}.png`} c={c} label={fmt(t.downloadPng, { name: `${p}.png` })} />
                <Button
                  type="button"
                  size="sm"
                  className="gap-1.5"
                  isLoading={busy}
                  disabled={!sheet}
                  onClick={async () => {
                    if (!sheet) return;
                    setBusy(true);
                    try {
                      const { default: JSZip } = await import("jszip");
                      const z = new JSZip();
                      z.file(`${p}.png`, sheet);
                      z.file(`${p}.css`, css);
                      z.file(`${p}.json`, json);
                      saveBlob(await z.generateAsync({ type: "blob" }), `${p}-sprites.zip`);
                    } finally {
                      setBusy(false);
                    }
                  }}
                >
                  <Download size={15} aria-hidden="true" />
                  {c.downloadAll}
                </Button>
              </div>
            </div>
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <CodeOut code={css} c={c} label="CSS" filename={`${p}.css`} />
            <CodeOut code={json} c={c} label={t.atlas} filename={`${p}.json`} />
          </div>
          <p className="text-xs text-text-tertiary">{fmt(t.usage, { cls: `${p} ${p}-${frames[0]?.name ?? "name"}` })}</p>
        </>
      )}
    </div>
  );
}
