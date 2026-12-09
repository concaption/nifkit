"use client";
// "On this device" mode of ai-image-generator: four free image models that run in the browser on WebGPU
// (SANA-Sprint, FLUX.2 klein, SDXS, Janus-Pro). Downloads happen only after a click, resume, stay on disk (OPFS) and
// can be removed. Nothing is uploaded. Pipelines: ./pipeline.ts; device checks: ./gate.ts.
import { useEffect, useRef, useState } from "react";
import { Copy, Download, ExternalLink, ImagePlus, RefreshCw, Shuffle, Sparkles, Square, Trash2, TriangleAlert, X } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { NumberField } from "@/components/ui/NumberField";
import { Slider } from "@/components/ui/Slider";
import { Textarea } from "@/components/ui/Textarea";
import { ChipGroup, download, fmt, formatBytes, type ToolProps } from "../kit";
import { caps as measure, gate, type Caps, type Gate } from "./gate";
import { randomSeed } from "./math";
import { LOCAL_MODELS, localModel, modelBytes, type Aspect, type LocalModel, type LocalModelId } from "./models";
import { downloadModel, downloadRef, generate, modelStatus, removeModel, sizeFor, StageError, type Ref } from "./pipeline";

type Result = { id: number; url: string; blob: Blob; prompt: string; model: LocalModelId; seed: number; w: number; h: number; rgba: Uint8ClampedArray };
type Status = { text: boolean; ref: boolean };
type Dl = { id: LocalModelId; loaded: number; total: number; bps: number; ref?: boolean };
type Prog = { stage: "prompt" | "reference" | "load" | "draw" | "decode"; image: number; done: number; total: number };

const ASPECTS: Aspect[] = ["1:1", "3:2", "2:3", "16:9", "9:16"];
const TAG: Record<LocalModelId, string> = { sana: "tagDefault", flux: "tagHq", sdxs: "tagLite", janus: "tagSmall" };
const slugify = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "").slice(0, 40) || "image";
const gb = (n: number) => `${(n / 1e9).toFixed(n < 1e9 ? 2 : 1)} GB`;

async function toPng(rgba: Uint8ClampedArray, w: number, h: number): Promise<Blob> {
  const cv = new OffscreenCanvas(w, h);
  cv.getContext("2d")!.putImageData(new ImageData(new Uint8ClampedArray(rgba), w, h), 0, 0);
  return cv.convertToBlob({ type: "image/png" });
}
async function fileToRef(f: File): Promise<Ref> {
  const bmp = await createImageBitmap(f);
  const max = 1536;
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const w = Math.round(bmp.width * k);
  const h = Math.round(bmp.height * k);
  const cv = new OffscreenCanvas(w, h);
  const ctx = cv.getContext("2d")!;
  ctx.drawImage(bmp, 0, 0, w, h);
  return { rgba: ctx.getImageData(0, 0, w, h).data, w, h };
}

export function LocalImageGen({ t, c, onUseKey }: ToolProps & { onUseKey: () => void }) {
  const [dev, setDev] = useState<Caps | null>(null);
  const [modelId, setModelId] = useState<LocalModelId>("sana");
  const [status, setStatus] = useState<Partial<Record<LocalModelId, Status>>>({});
  const [dl, setDl] = useState<Dl | null>(null);
  const [prompt, setPrompt] = useState(t.samplePrompt);
  const [aspect, setAspect] = useState<Aspect>("1:1");
  const [small, setSmall] = useState(true);
  const [steps, setSteps] = useState(2);
  const [seed, setSeed] = useState<number | null>(null);
  const [count, setCount] = useState(1);
  const [ref, setRef] = useState<{ ref: Ref; url: string } | null>(null);
  const [strength, setStrength] = useState(0.6);
  const [busy, setBusy] = useState(false);
  const [prog, setProg] = useState<Prog | null>(null);
  const [secs, setSecs] = useState(0);
  const [err, setErr] = useState<string | null>(null);
  const [results, setResults] = useState<Result[]>([]);
  const abort = useRef<AbortController | null>(null);
  const dlAbort = useRef<AbortController | null>(null);
  const idc = useRef(0);
  const fileIn = useRef<HTMLInputElement>(null);

  const m = localModel(modelId)!;
  const gates = Object.fromEntries(LOCAL_MODELS.map((x) => [x.id, dev ? gate(x, dev) : null])) as Record<LocalModelId, Gate | null>;
  const g = gates[modelId];
  const st = status[modelId];

  useEffect(() => {
    let live = true;
    measure().then((d) => {
      if (!live) return;
      setDev(d);
      // Start on the best model this device can run.
      const ok = LOCAL_MODELS.find((x) => gate(x, d).ok && x.id !== "flux");
      if (ok && !gate(localModel("sana")!, d).ok) setModelId(ok.id);
    });
    return () => {
      live = false;
    };
  }, []);
  const refresh = (x: LocalModel) => modelStatus(x).then((s) => setStatus((p) => ({ ...p, [x.id]: s }))).catch(() => {});
  useEffect(() => {
    if (!dev?.webgpu || !dev.opfs) return;
    LOCAL_MODELS.forEach(refresh);
  }, [dev]);
  useEffect(() => {
    setSteps(m.steps.def);
    if (!m.sizes[aspect]) setAspect("1:1");
    if (!m.reference) setRef(null);
  }, [modelId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!busy) return;
    const s = Date.now();
    const iv = setInterval(() => setSecs(Math.round((Date.now() - s) / 1000)), 500);
    return () => clearInterval(iv);
  }, [busy]);
  useEffect(
    () => () => {
      abort.current?.abort();
      dlAbort.current?.abort();
    },
    [],
  );

  const errText = (e: unknown) => {
    if (e instanceof DOMException && e.name === "AbortError") return null;
    const k = e instanceof StageError ? e.kind : "other";
    return k === "other" ? fmt(t.locErr_other, { msg: String((e as Error)?.message ?? e).slice(0, 200) }) : t["locErr_" + k];
  };

  async function startDownload(x: LocalModel, withRef = false) {
    if (dl) return;
    setErr(null);
    const ac = new AbortController();
    dlAbort.current = ac;
    const total = withRef && status[x.id]?.text ? 0 : modelBytes(x, withRef);
    setDl({ id: x.id, loaded: 0, total, bps: 0, ref: withRef });
    try {
      const on = (loaded: number, tot: number, bps: number) => setDl({ id: x.id, loaded, total: tot, bps, ref: withRef });
      if (withRef && status[x.id]?.text) await downloadRef(x, ac.signal, on);
      else await downloadModel(x, withRef, ac.signal, on);
    } catch (e) {
      const msg = errText(e);
      if (msg) setErr(msg);
    } finally {
      setDl(null);
      dlAbort.current = null;
      refresh(x);
    }
  }
  async function remove(x: LocalModel) {
    setErr(null);
    await removeModel(x).catch(() => {});
    refresh(x);
  }

  const needRef = !!ref && m.reference;
  const ready = !!g?.ok && !!st?.text && (!needRef || st.ref);
  async function run() {
    if (busy || !ready || !prompt.trim()) return;
    setErr(null);
    setBusy(true);
    setSecs(0);
    setProg({ stage: "prompt", image: 0, done: 0, total: 0 });
    const ac = new AbortController();
    abort.current = ac;
    const s0 = seed ?? randomSeed();
    const p = prompt.trim();
    try {
      await generate(
        modelId,
        { prompt: p, aspect, small, steps, seed: s0, count, ref: needRef ? ref!.ref : null, strength },
        {
          stage: (stage, image = 0) => setProg((o) => ({ stage, image, done: stage === "draw" ? 0 : (o?.done ?? 0), total: o?.total ?? 0 })),
          step: (image, done, total) => setProg((o) => ({ stage: o?.stage ?? "draw", image, done, total })),
          image: async (i, rgba, w, h, sd) => {
            const blob = await toPng(rgba, w, h);
            const r: Result = { id: ++idc.current, url: URL.createObjectURL(blob), blob, prompt: p, model: modelId, seed: m.seed ? sd : -1, w, h, rgba };
            setResults((x) => [r, ...x]);
          },
        },
        ac.signal,
      );
    } catch (e) {
      const msg = errText(e);
      if (msg) setErr(msg);
    } finally {
      setBusy(false);
      setProg(null);
      abort.current = null;
    }
  }

  async function copyImage(r: Result) {
    try {
      await navigator.clipboard.write([new ClipboardItem({ "image/png": r.blob })]);
    } catch {
      setErr(t.errCopy);
    }
  }
  function refFrom(r: Result) {
    if (ref) URL.revokeObjectURL(ref.url);
    setRef({ ref: { rgba: r.rgba, w: r.w, h: r.h }, url: URL.createObjectURL(r.blob) });
    if (!m.reference) setModelId(gates.sana?.ok ? "sana" : "flux");
  }
  async function pickRef(f: File | undefined) {
    if (!f) return;
    try {
      const r = await fileToRef(f);
      if (ref) URL.revokeObjectURL(ref.url);
      setRef({ ref: r, url: URL.createObjectURL(f) });
    } catch {
      setErr(t.locErr_image);
    }
  }

  if (dev && (!dev.webgpu || !dev.opfs))
    return (
      <div className="panel space-y-3">
        <p className="flex items-start gap-2 text-sm text-text-secondary">
          <TriangleAlert size={16} aria-hidden="true" className="mt-0.5 shrink-0 text-semantic-warning" />
          <span>{dev.webgpu ? t.locNoStorage : t.locNoWebgpu}</span>
        </p>
        <Button type="button" variant="secondary" onClick={onUseKey}>
          {t.locUseKey}
        </Button>
      </div>
    );

  const [W, H] = sizeFor(m, aspect, small);
  const stageText = prog ? (prog.stage === "draw" ? fmt(count > 1 ? t.locStageDrawN : t.locStageDraw, { i: prog.image + 1, n: count, done: prog.done, total: prog.total }) : t["locStage_" + prog.stage]) : "";
  const pct = prog && prog.stage === "draw" && prog.total ? Math.round(((prog.image + prog.done / prog.total) / count) * 100) : null;

  return (
    <div className="space-y-4">
      <div role="radiogroup" aria-label={t.locModel} className="grid gap-3 sm:grid-cols-2">
        {LOCAL_MODELS.map((x) => {
          const gx = gates[x.id];
          const sx = status[x.id];
          const sel = x.id === modelId;
          const [w0, h0] = x.sizes["1:1"]!;
          return (
            <div key={x.id} className={`min-w-0 rounded-2xl border p-3 ${sel ? "border-brand bg-surface-card" : "border-border"} ${gx && !gx.ok ? "opacity-70" : ""}`}>
              <button type="button" role="radio" aria-checked={sel} onClick={() => setModelId(x.id)} className="block w-full text-start">
                <span className="flex flex-wrap items-center gap-2">
                  <span className="font-medium" dir="ltr">
                    {x.name}
                  </span>
                  <span className="rounded-full bg-surface-section px-2 py-0.5 text-[11px] text-text-secondary">{t[TAG[x.id]]}</span>
                  {sx?.text && <span className="rounded-full bg-semantic-success/10 px-2 py-0.5 text-[11px] text-semantic-success">{t.locOnDevice}</span>}
                </span>
                <span className="mt-1 block text-xs text-text-tertiary">
                  <span dir="ltr">{gb(modelBytes(x))}</span> · <span dir="ltr">{x.id === "flux" ? "512-1024 px" : `${w0} px`}</span> · {t["locSpeed_" + x.id]}
                </span>
                <span className="mt-1 block text-xs text-text-tertiary">{t["locReq_" + x.id]}</span>
              </button>
              <p className="mt-1 flex flex-wrap gap-x-2 text-xs">
                {[x.licence, ...(x.licence.extra ?? [])].map((l) => (
                  <a key={l.url} href={l.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-0.5 text-text-link hover:underline" dir="ltr">
                    {l.name}
                    <ExternalLink size={11} aria-hidden="true" />
                  </a>
                ))}
              </p>
              {x.notice && <p className="mt-1 text-xs text-text-tertiary">{t[x.notice]}</p>}
              {gx && !gx.ok && (
                <p className="mt-2 text-xs text-semantic-warning" role="note">
                  {t["locGate_" + gx.reason]}
                </p>
              )}
              {gx?.ok && gx.warn && <p className="mt-2 text-xs text-text-tertiary">{t["locWarn_" + gx.warn]}</p>}
              {gx?.ok && (
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  {dl?.id === x.id ? (
                    <>
                      <div className="h-2 min-w-24 flex-1 overflow-hidden rounded-full bg-surface-section" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={dl.total ? Math.round((dl.loaded / dl.total) * 100) : 0} aria-label={t.locDownloading}>
                        <div className="h-full bg-brand transition-[width]" style={{ width: `${dl.total ? (dl.loaded / dl.total) * 100 : 0}%` }} />
                      </div>
                      <span className="text-xs text-text-tertiary" dir="ltr">
                        {formatBytes(dl.loaded)} / {formatBytes(dl.total)}
                        {dl.bps > 0 ? ` · ${formatBytes(dl.bps)}/s` : ""}
                      </span>
                      <Button type="button" size="sm" variant="ghost" onClick={() => dlAbort.current?.abort()}>
                        {t.locPause}
                      </Button>
                    </>
                  ) : sx?.text ? (
                    <Button type="button" size="sm" variant="ghost" className="gap-1.5" onClick={() => remove(x)} disabled={busy || !!dl}>
                      <Trash2 size={13} aria-hidden="true" />
                      {t.locRemove}
                    </Button>
                  ) : (
                    <Button type="button" size="sm" variant={sel ? "primary" : "secondary"} className="gap-1.5" onClick={() => (setModelId(x.id), startDownload(x))} disabled={!!dl}>
                      <Download size={13} aria-hidden="true" />
                      {fmt(t.locDownload, { size: gb(modelBytes(x)) })}
                    </Button>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      <form
        className="panel space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          run();
        }}
      >
        <Textarea
          label={t.prompt}
          rows={3}
          dir="auto"
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          placeholder={t.promptPh}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
              e.preventDefault();
              run();
            }
          }}
        />
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" variant="ghost" className="gap-1.5" onClick={() => setPrompt(t["locSample" + (1 + Math.floor(Math.random() * 4))] ?? t.samplePrompt)}>
            <Shuffle size={13} aria-hidden="true" />
            {t.locSamplePrompt}
          </Button>
        </div>
        {Object.keys(m.sizes).length > 1 && <ChipGroup label={t.shape} showLabel="inline" size="sm" value={aspect} onChange={setAspect} options={ASPECTS.filter((a) => m.sizes[a]).map((a) => ({ value: a, label: t["ar_" + a.replace(":", "x")], title: a }))} />}
        <div className="flex flex-wrap items-end gap-3">
          {m.smallSizes && <ChipGroup label={t.locSize} showLabel="inline" size="sm" value={small ? "s" : "l"} onChange={(v) => setSmall(v === "s")} options={[{ value: "s", label: t.locFast }, { value: "l", label: t.locFull }]} />}
          {m.steps.options.length > 1 && <ChipGroup label={t.locSteps} showLabel="inline" size="sm" value={String(steps)} onChange={(v) => setSteps(Number(v))} options={m.steps.options.map((n) => ({ value: String(n), label: String(n) }))} />}
          <NumberField label={t.count} min={1} max={4} step={1} value={count} onChange={(v) => setCount(Math.max(1, Math.min(4, v ?? 1)))} className="w-28" />
          {m.seed && (
            <div className="flex items-end gap-1">
              <NumberField label={t.seed} min={0} max={4294967294} step={1} value={seed} allowEmpty onChange={setSeed} placeholder={t.seedPh} className="w-40" />
              <IconButton size="sm" label={t.locRandomSeed} onClick={() => setSeed(randomSeed())}>
                <Shuffle size={14} aria-hidden="true" />
              </IconButton>
            </div>
          )}
        </div>
        {m.reference && (
          <div className="space-y-2">
            {ref ? (
              <div className="flex flex-wrap items-center gap-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={ref.url} alt={t.locRefAlt} className="h-16 w-16 rounded-lg border border-border object-cover" />
                <div className="min-w-48 flex-1">
                  <Slider label={t.locStrength} min={0.1} max={1} step={0.05} value={strength} onChange={setStrength} formatValue={(v) => `${Math.round(v * 100)}%`} thumbLabel={t.locStrength} />
                </div>
                <IconButton size="sm" label={t.locRefClear} onClick={() => (URL.revokeObjectURL(ref.url), setRef(null))}>
                  <X size={14} aria-hidden="true" />
                </IconButton>
              </div>
            ) : (
              <Button type="button" size="sm" variant="ghost" className="gap-1.5" onClick={() => fileIn.current?.click()}>
                <ImagePlus size={14} aria-hidden="true" />
                {t.locRefAdd}
              </Button>
            )}
            <input ref={fileIn} type="file" accept="image/*" hidden onChange={(e) => (pickRef(e.target.files?.[0]), (e.target.value = ""))} />
            {ref && st?.text && !st.ref && (
              <p className="flex flex-wrap items-center gap-2 text-xs text-text-tertiary">
                {t.locRefNeeds}
                <Button type="button" size="sm" variant="secondary" onClick={() => startDownload(m, true)} disabled={!!dl}>
                  {fmt(t.locDownload, { size: gb(modelBytes(m, true) - modelBytes(m)) })}
                </Button>
              </p>
            )}
          </div>
        )}
        <div className="flex flex-wrap items-center gap-3">
          {busy ? (
            <Button type="button" variant="secondary" className="gap-1.5" onClick={() => abort.current?.abort()}>
              <Square size={14} aria-hidden="true" />
              {fmt(t.stop, { s: secs })}
            </Button>
          ) : (
            <Button type="submit" variant="primary" className="gap-1.5" disabled={!ready || !prompt.trim()}>
              <Sparkles size={15} aria-hidden="true" />
              {count > 1 ? fmt(t.generateN, { n: count }) : t.generate}
            </Button>
          )}
          <p className="text-xs text-text-tertiary">
            <span dir="ltr">
              {W} × {H}
            </span>{" "}
            · {t.locFree}
          </p>
        </div>
        {!busy && g?.ok && !st?.text && <p className="text-xs text-text-tertiary">{fmt(t.locNeedDownload, { name: m.name })}</p>}
        {busy && prog && (
          <div className="space-y-1" aria-live="polite">
            <div className="h-2 overflow-hidden rounded-full bg-surface-section" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct ?? undefined} aria-label={stageText}>
              <div className={`h-full bg-brand ${pct == null ? "w-1/3 animate-pulse" : "transition-[width]"}`} style={pct == null ? undefined : { width: `${pct}%` }} />
            </div>
            <p className="text-xs text-text-tertiary">{stageText}</p>
          </div>
        )}
        {err && (
          <p role="alert" className="text-sm text-semantic-error">
            {err}
          </p>
        )}
      </form>

      <section aria-live="polite" aria-busy={busy} className="space-y-3">
        {results.length > 1 && (
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" variant="ghost" onClick={() => (results.forEach((r) => URL.revokeObjectURL(r.url)), setResults([]))}>
              {c.clear}
            </Button>
          </div>
        )}
        {!results.length && !busy && <p className="rounded-2xl border border-dashed border-border px-4 py-8 text-center text-sm text-text-tertiary">{t.locEmpty}</p>}
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {results.map((r) => (
            <figure key={r.id} className="min-w-0 overflow-hidden rounded-2xl border border-border bg-surface-card">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={r.url} alt={r.prompt} width={r.w} height={r.h} className="h-auto w-full bg-surface-section object-contain" />
              <figcaption className="space-y-2 p-3">
                <p className="line-clamp-2 text-[13px] text-text-secondary" dir="auto" title={r.prompt}>
                  {r.prompt}
                </p>
                <p className="text-xs text-text-tertiary" dir="ltr">
                  {localModel(r.model)?.name} · {r.w}×{r.h}
                  {r.seed >= 0 ? ` · seed ${r.seed}` : ""}
                </p>
                <div className="flex flex-wrap gap-1">
                  <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={() => download(r.blob, `${slugify(r.prompt)}.png`)}>
                    <Download size={14} aria-hidden="true" />
                    {c.download}
                  </Button>
                  <IconButton size="sm" label={t.copyImage} onClick={() => copyImage(r)}>
                    <Copy size={14} aria-hidden="true" />
                  </IconButton>
                  <IconButton size="sm" label={t.reuse} onClick={() => (setPrompt(r.prompt), r.seed >= 0 && setSeed(r.seed))}>
                    <RefreshCw size={14} aria-hidden="true" />
                  </IconButton>
                  {(gates.sana?.ok || gates.flux?.ok) && (
                    <IconButton size="sm" label={t.locUseRef} onClick={() => refFrom(r)}>
                      <ImagePlus size={14} aria-hidden="true" />
                    </IconButton>
                  )}
                  <IconButton size="sm" label={c.remove} onClick={() => (URL.revokeObjectURL(r.url), setResults((x) => x.filter((y) => y.id !== r.id)))}>
                    <Trash2 size={14} aria-hidden="true" />
                  </IconButton>
                </div>
              </figcaption>
            </figure>
          ))}
        </div>
      </section>
      <p className="text-xs text-text-tertiary">{t.locPrivacy}</p>
    </div>
  );
}
