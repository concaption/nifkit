"use client";
// Noise texture generator on the design-kit editor (2026-12-06, design-adopt): tiled canvas, looks gallery rendered
// by the generator itself, ChipGrid / ValueSlider / HexField, undo/redo, URL state, ExportPanel (W/H, PNG/WebP/JPG,
// Copy image, Copy CSS data URI for small tiles).
import { useEffect, useMemo, useRef, useState } from "react";
import { Redo, RotateCcw, Shuffle, Undo } from "@/components/icons";
import { CanvasToolbar, Check, ChipGrid, EditorLayout, ExportPanel, HexField, InspectorHint, InspectorSection, PresetGallery, ToolbarButton, ToolbarDivider, formatBytes, fmt, useUndo, useUrlState, ValueSlider, type ToolProps } from "./kit";
import { parseColor } from "./_design/color";
import { CHECKER, canvasBlob, useObjectUrl } from "./_design/ui";

type Kind = "grain" | "smooth" | "clouds";

function hash(x: number, y: number, seed: number) {
  let h = (x * 374761393 + y * 668265263 + seed * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Tileable fractal value noise in [0,1]. */
function valueNoise(w: number, h: number, cell: number, octaves: number, seed: number) {
  const out = new Float32Array(w * h);
  let amp = 1, total = 0, c = cell;
  for (let o = 0; o < octaves; o++) {
    const px = Math.max(1, Math.round(w / c)), py = Math.max(1, Math.round(h / c));
    const sx = px / w, sy = py / h;
    for (let y = 0; y < h; y++) {
      const fy = y * sy, y0 = Math.floor(fy), ty = fy - y0, vy = ty * ty * (3 - 2 * ty);
      const ya = y0 % py, yb = (y0 + 1) % py;
      for (let x = 0; x < w; x++) {
        const fx = x * sx, x0 = Math.floor(fx), tx = fx - x0, vx = tx * tx * (3 - 2 * tx);
        const xa = x0 % px, xb = (x0 + 1) % px;
        const a = hash(xa, ya, seed + o), b = hash(xb, ya, seed + o), cc = hash(xa, yb, seed + o), d = hash(xb, yb, seed + o);
        out[y * w + x] += amp * (a + (b - a) * vx + (cc - a + (a - b - cc + d) * vx) * vy);
      }
    }
    total += amp;
    amp *= 0.5;
    c = Math.max(1, c / 2);
  }
  for (let i = 0; i < out.length; i++) out[i] /= total;
  return out;
}

type S = { w: number; h: number; kind: Kind; scale: number; octaves: number; intensity: number; contrastV: number; mono: boolean; transparent: boolean; base: string; seed: number };
const INIT: S = { w: 512, h: 512, kind: "grain", scale: 32, octaves: 4, intensity: 60, contrastV: 100, mono: true, transparent: false, base: "#808080", seed: 7 };
const KINDS: Kind[] = ["grain", "smooth", "clouds"];
const LOOKS: Partial<S>[] = [
  { kind: "grain", intensity: 60, contrastV: 100, mono: true, transparent: false, base: "#808080" },
  { kind: "grain", intensity: 35, contrastV: 100, mono: true, transparent: true },
  { kind: "grain", intensity: 45, contrastV: 120, mono: false, transparent: false, base: "#1e293b" },
  { kind: "smooth", scale: 4, intensity: 18, contrastV: 100, mono: true, transparent: false, base: "#f1ebe0" },
  { kind: "smooth", scale: 32, intensity: 50, contrastV: 100, mono: true, transparent: false, base: "#808080" },
  { kind: "clouds", scale: 64, octaves: 5, intensity: 45, contrastV: 120, mono: true, transparent: false, base: "#7c9cff" },
  { kind: "clouds", scale: 8, octaves: 6, intensity: 35, contrastV: 140, mono: true, transparent: false, base: "#9ca3af" },
  { kind: "clouds", scale: 16, octaves: 4, intensity: 70, contrastV: 250, mono: false, transparent: false, base: "#808080" },
];

/** One noise field (channel `ch`) for the settings. */
function field(o: S, W: number, H: number, ch: number) {
  if (o.kind === "grain") {
    const f = new Float32Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) f[y * W + x] = hash(x, y, o.seed * 31 + ch);
    return f;
  }
  return valueNoise(W, H, o.kind === "smooth" ? o.scale : o.scale * 4, o.kind === "smooth" ? 1 : o.octaves, o.seed * 31 + ch * 101);
}

/** Fields to pixels (same maths as before the editor move). */
function compose(o: S, fields: Float32Array[], W: number, H: number, img: ImageData) {
  const d = img.data;
  const bc = parseColor(o.base) ?? { r: 128, g: 128, b: 128, a: 1 };
  const k = o.intensity / 100, ct = o.contrastV / 100;
  for (let i = 0, p = 0; i < W * H; i++, p += 4) {
    for (let ch = 0; ch < 3; ch++) {
      const n = (fields[o.mono ? 0 : ch][i] - 0.5) * ct;
      const v = o.transparent ? 0.5 + n : n;
      if (o.transparent) d[p + ch] = v > 0.5 ? 255 : 0;
      else d[p + ch] = Math.max(0, Math.min(255, [bc.r, bc.g, bc.b][ch] + n * 255 * k * 2));
    }
    if (o.transparent) {
      const n = Math.abs(fields[0][i] - 0.5) * 2 * ct;
      d[p + 3] = Math.max(0, Math.min(255, n * 255 * k));
    } else d[p + 3] = 255;
  }
}

/** Small synchronous render for gallery thumbnails (a real crop of the output at its true scale). */
function thumb(o: S, side = 96) {
  const cv = document.createElement("canvas");
  cv.width = side;
  cv.height = side;
  const ctx = cv.getContext("2d")!;
  const img = ctx.createImageData(side, side);
  const fields = Array.from({ length: o.mono ? 1 : 3 }, (_, ch) => field(o, side, side, ch));
  compose(o, fields, side, side, img);
  ctx.putImageData(img, 0, 0);
  return cv.toDataURL("image/png");
}
const hex6 = (v: string) => (/^[0-9a-f]{6}$/i.test(v) ? `#${v.toLowerCase()}` : null);

export default function NoiseTextureGenerator({ t, c }: ToolProps) {
  const u = useUndo<S>(INIT);
  const s = u.state;
  const set = (p: Partial<S>, merge?: string) => u.set((x) => ({ ...x, ...p }), merge ? { merge } : undefined);
  const quiet = (p: Partial<S>) => u.set((x) => ({ ...x, ...p }), { history: false });
  const num = (k: keyof S, lo: number, hi: number) => ({ value: s[k] as number, default: INIT[k] as number, set: (v: number) => quiet({ [k]: Math.round(Math.min(hi, Math.max(lo, v))) } as Partial<S>) });
  useUrlState({
    k: { value: s.kind as string, default: INIT.kind as string, set: (v: string) => KINDS.includes(v as Kind) && quiet({ kind: v as Kind }) },
    w: num("w", 8, 4096),
    h: num("h", 8, 4096),
    sc: num("scale", 2, 256),
    oc: num("octaves", 1, 8),
    i: num("intensity", 1, 100),
    ct: num("contrastV", 10, 300),
    mono: { value: s.mono, default: INIT.mono, set: (v: boolean) => quiet({ mono: v }) },
    tr: { value: s.transparent, default: INIT.transparent, set: (v: boolean) => quiet({ transparent: v }) },
    base: { value: s.base.slice(1), default: INIT.base.slice(1), set: (v: string) => hex6(v) && quiet({ base: hex6(v)! }) },
    seed: num("seed", 0, 999999),
  });

  const [blob, setBlob] = useState<Blob | null>(null);
  const [busy, setBusy] = useState(false);
  const [dataUrl, setDataUrl] = useState("");
  const url = useObjectUrl(blob);
  const gen = useRef(0);
  const last = useRef<HTMLCanvasElement | null>(null);
  const { w, h } = s;

  useEffect(() => {
    const id = ++gen.current;
    setBusy(true);
    const timer = setTimeout(async () => {
      const W = Math.min(4096, Math.max(1, w)), H = Math.min(4096, Math.max(1, h));
      const cv = document.createElement("canvas");
      cv.width = W;
      cv.height = H;
      const ctx = cv.getContext("2d")!;
      const img = ctx.createImageData(W, H);
      const fields: Float32Array[] = [];
      for (let ch = 0; ch < (s.mono ? 1 : 3); ch++) {
        fields.push(field(s, W, H, ch));
        await new Promise((r) => setTimeout(r, 0));
        if (id !== gen.current) return;
      }
      compose(s, fields, W, H, img);
      ctx.putImageData(img, 0, 0);
      const b = await canvasBlob(cv);
      if (id !== gen.current) return;
      last.current = cv;
      setBlob(b);
      setDataUrl(W * H <= 256 * 256 ? cv.toDataURL("image/png") : "");
      setBusy(false);
    }, 150);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [w, h, s.kind, s.scale, s.octaves, s.intensity, s.contrastV, s.mono, s.transparent, s.base, s.seed]);

  const css = dataUrl ? `background-image: url("${dataUrl}");\nbackground-repeat: repeat;` : "";
  const look = LOOKS.findIndex((l) => (Object.keys(l) as (keyof S)[]).every((k) => l[k] === s[k]));
  const thumbs = useMemo(() => (typeof document === "undefined" ? [] : LOOKS.map((l) => thumb({ ...INIT, ...l, seed: s.seed }))), [s.seed]);
  const reseed = () => set({ seed: Math.floor(Math.random() * 100000) });
  const raster = (fw: number, fh: number) => {
    const cv = document.createElement("canvas");
    cv.width = fw;
    cv.height = fh;
    const ctx = cv.getContext("2d")!;
    if (last.current) ctx.drawImage(last.current, 0, 0, fw, fh);
    return cv;
  };

  const canvas = (
    <div className="h-full w-full overflow-hidden rounded-xl shadow-card ring-1 ring-black/5" style={CHECKER}>
      {url && <div className="h-full w-full" style={{ backgroundImage: `url(${url})`, backgroundRepeat: "repeat" }} role="img" aria-label={t.preview} />}
    </div>
  );
  const toolbar = (
    <CanvasToolbar label={t.randomize}>
      <ToolbarButton label={t.randomize} onClick={reseed}>
        <Shuffle />
      </ToolbarButton>
      <ToolbarDivider />
      <ToolbarButton label={c.undo ?? "Undo"} shortcut="mod+Z" disabled={!u.canUndo} onClick={u.undo}>
        <Undo />
      </ToolbarButton>
      <ToolbarButton label={c.redo ?? "Redo"} shortcut="mod+Shift+Z" disabled={!u.canRedo} onClick={u.redo}>
        <Redo />
      </ToolbarButton>
      <ToolbarDivider />
      <ToolbarButton label={c.reset ?? "Reset"} onClick={() => set(INIT)}>
        <RotateCcw />
      </ToolbarButton>
    </CanvasToolbar>
  );

  const inspector = (
    <>
      <InspectorSection label={c.presets ?? "Presets"}>
        <PresetGallery label={c.presets ?? "Presets"} value={look >= 0 ? String(look) : null} onPick={(i) => set(LOOKS[Number(i)])} items={LOOKS.map((l, i) => ({ value: String(i), label: `${t[l.kind ?? "grain"]}${l.transparent ? ` · ${t.transparent}` : l.base ? ` · ${l.base}` : ""}`, src: thumbs[i] }))} />
      </InspectorSection>
      <InspectorSection label={t.type} action={{ label: t.randomize, onClick: reseed }}>
        <ChipGrid label={t.type} value={s.kind} onChange={(v) => set({ kind: v })} options={KINDS.map((k) => ({ value: k, label: t[k] }))} />
        <ValueSlider label={t.intensity} value={s.intensity} onChange={(v) => set({ intensity: v }, "i")} onChangeEnd={u.commit} min={1} max={100} unit="%" defaultValue={INIT.intensity} />
        <ValueSlider label={t.contrast} value={s.contrastV} onChange={(v) => set({ contrastV: v }, "ct")} onChangeEnd={u.commit} min={10} max={300} unit="%" defaultValue={INIT.contrastV} />
        {s.kind !== "grain" && <ValueSlider label={t.scale} value={s.scale} onChange={(v) => set({ scale: v }, "sc")} onChangeEnd={u.commit} min={2} max={256} unit="px" defaultValue={INIT.scale} />}
        {s.kind === "clouds" && <ValueSlider label={t.detail} value={s.octaves} onChange={(v) => set({ octaves: v }, "oc")} onChangeEnd={u.commit} min={1} max={8} defaultValue={INIT.octaves} />}
      </InspectorSection>
      <InspectorSection label={t.base}>
        <div className="flex flex-col items-start gap-2">
          <Check label={t.mono} v={s.mono} set={(v) => set({ mono: v })} />
          <Check label={t.transparent} v={s.transparent} set={(v) => set({ transparent: v })} />
        </div>
        {!s.transparent && <HexField label={t.base} value={s.base} onChange={(v) => set({ base: v }, "base")} eyedropperLabel={c.pickScreenColor} />}
      </InspectorSection>
      <InspectorSection label={c.export ?? "Export"}>
        <ExportPanel
          c={c}
          name={`noise-${s.kind}`}
          size={[w, h]}
          onSizeChange={([nw, nh]) => set({ w: Math.min(4096, Math.max(8, nw)), h: Math.min(4096, Math.max(8, nh)) })}
          scales={[1]}
          formats={["png", "webp", "jpg"]}
          raster={raster}
          jpgBackground={s.base}
          code={css ? [{ id: "css", label: "CSS", code: css }] : undefined}
        />
        <InspectorHint>{busy ? c.processing : blob ? fmt(t.info, { w, h, size: formatBytes(blob.size) }) : ""}</InspectorHint>
        <InspectorHint>{t.tileable}</InspectorHint>
        <InspectorHint>{css ? t.cssHint : t.cssTooBig}</InspectorHint>
      </InspectorSection>
    </>
  );

  return <EditorLayout canvas={canvas} inspector={inspector} toolbar={toolbar} inspectorLabel={c.settings} />;
}
