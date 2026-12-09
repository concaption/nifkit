"use client";
// AI image generator on the user's own key: OpenAI (GPT Image, DALL-E 3), Stability AI and Gemini image models.
// Research and spec: memory/discovery/tool-research/ai-image-generator.md. Keys: src/lib/key-vault.ts.
// Second mode, "On this device": free local models on WebGPU (./_local-imagegen, see ai-image-generator-local.md).
import { useEffect, useMemo, useRef, useState } from "react";
import { Copy, Download, RefreshCw, Sparkles, Square, Trash2 } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Textarea } from "@/components/ui/Textarea";
import { ChipGroup, Check, download, fmt, MoreOptions, Presets, type ToolProps, usePresets, useUrlState } from "./kit";
import { generateImages, IMG_MODELS, openaiSize, type Aspect, type ImgProvider } from "./_tk-byok/images";
import { byokErrorText, KeyGate, useKeyReady } from "./_tk-byok/ui";
import { LocalImageGen } from "./_local-imagegen/LocalImageGen";

type Result = { id: number; url: string; blob: Blob; prompt: string; model: string; provider: ImgProvider; size: string; revised?: string };
const PROVIDERS: ImgProvider[] = ["openai", "stability", "gemini"];
const ASPECTS: Aspect[] = ["1:1", "3:2", "2:3", "16:9", "9:16"];
const STYLES = ["none", "photo", "illustration", "render3d", "watercolor", "pixel", "lineart", "flat"] as const;
type Style = (typeof STYLES)[number];
const DEF_MODEL: Record<ImgProvider, string> = { openai: "gpt-image-1", stability: "core", gemini: "gemini-2.5-flash-image" };
const usd = (n: number) => `$${n < 0.1 ? n.toFixed(3) : n.toFixed(2)}`;
const extOf = (b: Blob) => (b.type.split("/")[1] || "png").replace("jpeg", "jpg");
const slugify = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "").slice(0, 40) || "image";

type Mode = "key" | "local";

export default function AiImageGenerator({ t, c }: ToolProps) {
  const [mode, setMode] = useState<Mode>("key");
  // The local mode measures the GPU and checks the disk when it mounts: mount it the first time it is opened, then
  // keep both modes mounted so switching keeps each one's pictures and settings.
  const [seenLocal, setSeenLocal] = useState(false);
  useEffect(() => {
    if (mode === "local") setSeenLocal(true);
  }, [mode]);
  useUrlState({ mode: { value: mode, set: (v) => (v === "local" || v === "key") && setMode(v), default: "key" } });
  return (
    <div className="space-y-4">
      <ChipGroup label={t.locMode} showLabel="inline" value={mode} onChange={setMode} options={[{ value: "key" as Mode, label: t.modeKey }, { value: "local" as Mode, label: t.modeLocal }]} />
      <div hidden={mode !== "key"}>
        <KeyMode t={t} c={c} />
      </div>
      <div hidden={mode !== "local"}>{(seenLocal || mode === "local") && <LocalImageGen t={t} c={c} onUseKey={() => setMode("key")} />}</div>
    </div>
  );
}

function KeyMode({ t, c }: ToolProps) {
  const [provider, setProvider] = useState<ImgProvider>("openai");
  const [model, setModel] = useState(DEF_MODEL.openai);
  const [aspect, setAspect] = useState<Aspect>("1:1");
  const [style, setStyle] = useState<Style>("none");
  const [prompt, setPrompt] = useState(t.samplePrompt);
  const [quality, setQuality] = useState("medium");
  const [n, setN] = useState(1);
  const [transparent, setTransparent] = useState(false);
  const [negative, setNegative] = useState("");
  const [seed, setSeed] = useState<number | null>(null);
  const [format, setFormat] = useState<"png" | "jpeg" | "webp">("png");
  useUrlState({
    p: { value: provider, set: (v) => PROVIDERS.includes(v as ImgProvider) && setProvider(v as ImgProvider), default: "openai" },
    m: { value: model, set: (v) => IMG_MODELS.some((x) => x.id === v) && setModel(v), default: DEF_MODEL[provider] },
    ar: { value: aspect, set: (v) => ASPECTS.includes(v as Aspect) && setAspect(v as Aspect), default: "1:1" },
    style: { value: style, set: (v) => (STYLES as readonly string[]).includes(v) && setStyle(v as Style), default: "none" },
  });
  const presets = usePresets(
    [
      { id: "square-post", label: t.preSquare, hint: t.preSquareHint, values: { aspect: "1:1" as Aspect, style: "none" as Style } },
      { id: "blog-header", label: t.preBlog, hint: t.preBlogHint, values: { aspect: "16:9" as Aspect, style: "illustration" as Style } },
      { id: "story", label: t.preStory, hint: t.preStoryHint, values: { aspect: "9:16" as Aspect, style: "photo" as Style } },
      { id: "portrait", label: t.prePortrait, hint: t.prePortraitHint, values: { aspect: "2:3" as Aspect, style: "photo" as Style } },
      { id: "logo", label: t.preLogo, hint: t.preLogoHint, values: { aspect: "1:1" as Aspect, style: "flat" as Style } },
      { id: "product", label: t.preProduct, hint: t.preProductHint, values: { aspect: "1:1" as Aspect, style: "photo" as Style }, run: () => setPrompt(t.productPrompt) },
    ],
    { aspect: [aspect, setAspect], style: [style, setStyle] },
  );

  const m = IMG_MODELS.find((x) => x.id === model) ?? IMG_MODELS[0];
  const models = IMG_MODELS.filter((x) => x.provider === provider);
  useEffect(() => {
    if (m.provider !== provider) setModel(DEF_MODEL[provider]);
  }, [provider, m.provider]);
  useEffect(() => {
    if (m.qualities && !m.qualities.includes(quality)) setQuality(m.qualities[Math.min(1, m.qualities.length - 1)]);
  }, [m, quality]);
  const key = useKeyReady(provider);
  const count = Math.max(1, Math.min(m.maxN, n));
  const each = m.cost(quality);
  const finalPrompt = useMemo(() => (style === "none" ? prompt.trim() : `${prompt.trim()}${prompt.trim() ? ". " : ""}${t["style_" + style + "Words"]}`), [prompt, style, t]);
  const pixels = provider === "openai" ? openaiSize(model, aspect) : aspect;

  const [results, setResults] = useState<Result[]>([]);
  const [busy, setBusy] = useState(false);
  const [secs, setSecs] = useState(0);
  const [err, setErr] = useState<string | null>(null);
  const abort = useRef<AbortController | null>(null);
  const idc = useRef(0);
  useEffect(() => () => results.forEach((r) => URL.revokeObjectURL(r.url)), []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!busy) return;
    const s = Date.now();
    const iv = setInterval(() => setSecs(Math.round((Date.now() - s) / 1000)), 500);
    return () => clearInterval(iv);
  }, [busy]);

  async function run() {
    if (!finalPrompt || busy || !key.ready) return;
    setErr(null);
    setBusy(true);
    setSecs(0);
    const ac = new AbortController();
    abort.current = ac;
    try {
      const imgs = await generateImages({ provider, model, prompt: finalPrompt, aspect, quality: m.qualities ? quality : undefined, n: count, transparent: m.transparent && transparent, negative: m.negative ? negative : undefined, seed: m.seed && seed != null ? seed : undefined, format, signal: ac.signal });
      const add = imgs.map((x) => ({ id: ++idc.current, url: URL.createObjectURL(x.blob), blob: x.blob, prompt: finalPrompt, model, provider, size: x.size ?? pixels, revised: x.revised }));
      setResults((r) => [...add, ...r]);
    } catch (e) {
      setErr(byokErrorText(e, c, provider, { blocked: t.errBlocked, quota: fmt(t.errQuota, { name: provider }) }));
    } finally {
      setBusy(false);
      abort.current = null;
    }
  }

  async function copyImage(r: Result) {
    try {
      let blob = r.blob;
      if (blob.type !== "image/png") {
        const bmp = await createImageBitmap(blob);
        const cv = document.createElement("canvas");
        cv.width = bmp.width;
        cv.height = bmp.height;
        cv.getContext("2d")!.drawImage(bmp, 0, 0);
        blob = await new Promise<Blob>((res, rej) => cv.toBlob((b) => (b ? res(b) : rej(new Error("png"))), "image/png"));
      }
      await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
    } catch {
      setErr(t.errCopy);
    }
  }
  async function downloadAll() {
    const { default: JSZip } = await import("jszip");
    const zip = new JSZip();
    results.forEach((r, i) => zip.file(`${String(i + 1).padStart(2, "0")}-${slugify(r.prompt)}.${extOf(r.blob)}`, r.blob));
    download(await zip.generateAsync({ type: "blob" }), "ai-images.zip", "application/zip");
  }

  return (
    <div className="space-y-4">
      <Presets ctl={presets} c={c} />
      <ChipGroup label={t.provider} showLabel="inline" value={provider} onChange={setProvider} options={PROVIDERS.map((p) => ({ value: p, label: t["prov_" + p], dir: "ltr" as const }))} />
      <KeyGate c={c} providers={[provider]} value={provider} />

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
        <ChipGroup label={t.shape} showLabel="inline" size="sm" value={aspect} onChange={setAspect} options={ASPECTS.map((a) => ({ value: a, label: t["ar_" + a.replace(":", "x")], title: a }))} />
        <ChipGroup label={t.style} showLabel="inline" size="sm" value={style} onChange={setStyle} options={STYLES.map((s) => ({ value: s, label: t["style_" + s] }))} />
        <div className="flex flex-wrap items-end gap-3">
          <Select size="sm" label={t.model} value={model} onChange={setModel} options={models.map((x) => ({ value: x.id, label: x.label, description: fmt(t.costEach, { cost: usd(x.cost(x.qualities ? quality : "")) }) }))} containerClassName="w-64" searchable={false} />
          {m.qualities && <Select size="sm" label={t.quality} value={quality} onChange={setQuality} options={m.qualities.map((q) => ({ value: q, label: t["q_" + q] ?? q, description: usd(m.cost(q)) }))} containerClassName="w-36" searchable={false} />}
          {m.maxN > 1 && <NumberField label={t.count} min={1} max={m.maxN} step={1} value={count} onChange={(v) => setN(v ?? 1)} className="w-32" />}
        </div>
        {style !== "none" && (
          <p className="text-xs text-text-tertiary" dir="auto">
            {fmt(t.finalPrompt, { prompt: finalPrompt })}
          </p>
        )}
        <MoreOptions c={c}>
          <div className="grid gap-3 sm:grid-cols-2">
            <Select size="sm" label={t.format} value={format} onChange={(v) => setFormat(v as "png" | "jpeg" | "webp")} options={["png", "jpeg", "webp"].map((x) => ({ value: x, label: x.toUpperCase() }))} searchable={false} />
            {m.transparent && <Check label={t.transparent} v={transparent} set={setTransparent} />}
            {m.negative && <Input label={t.negative} dir="auto" value={negative} onChange={(e) => setNegative(e.target.value)} placeholder={t.negativePh} />}
            {m.seed && <NumberField label={t.seed} min={0} max={4294967294} step={1} value={seed} allowEmpty onChange={setSeed} placeholder={t.seedPh} />}
          </div>
        </MoreOptions>
        <div className="flex flex-wrap items-center gap-3">
          {busy ? (
            <Button type="button" variant="secondary" className="gap-1.5" onClick={() => abort.current?.abort()}>
              <Square size={14} aria-hidden="true" />
              {fmt(t.stop, { s: secs })}
            </Button>
          ) : (
            <Button type="submit" variant="primary" className="gap-1.5" disabled={!finalPrompt || !key.ready}>
              <Sparkles size={15} aria-hidden="true" />
              {count > 1 ? fmt(t.generateN, { n: count }) : t.generate}
            </Button>
          )}
          <p className="text-xs text-text-tertiary">
            <span dir="ltr">{pixels}</span> · {fmt(t.costLine, { cost: usd(each * count) })}
          </p>
        </div>
        {err && (
          <p role="alert" className="text-sm text-semantic-error">
            {err}
          </p>
        )}
      </form>

      <section aria-live="polite" aria-busy={busy} className="space-y-3">
        {results.length > 1 && (
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={downloadAll}>
              <Download size={14} aria-hidden="true" />
              {c.downloadAll}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => {
                results.forEach((r) => URL.revokeObjectURL(r.url));
                setResults([]);
              }}
            >
              {c.clear}
            </Button>
          </div>
        )}
        {!results.length && !busy && <p className="rounded-2xl border border-dashed border-border px-4 py-8 text-center text-sm text-text-tertiary">{t.empty}</p>}
        {busy && <div className="flex aspect-square max-w-sm animate-pulse items-center justify-center rounded-2xl bg-surface-section text-sm text-text-tertiary">{fmt(t.working, { s: secs })}</div>}
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {results.map((r) => (
            <figure key={r.id} className="overflow-hidden rounded-2xl border border-border bg-surface-card">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={r.url} alt={r.prompt} className="w-full bg-surface-section object-contain" style={{ backgroundImage: "repeating-conic-gradient(rgb(0 0 0 / .06) 0 25%, transparent 0 50%)", backgroundSize: "16px 16px" }} />
              <figcaption className="space-y-2 p-3">
                <p className="line-clamp-2 text-[13px] text-text-secondary" dir="auto" title={r.prompt}>
                  {r.prompt}
                </p>
                {r.revised && r.revised !== r.prompt && (
                  <p className="line-clamp-3 text-xs text-text-tertiary" dir="auto">
                    {fmt(t.revised, { text: r.revised })}
                  </p>
                )}
                <p className="text-xs text-text-tertiary" dir="ltr">
                  {IMG_MODELS.find((x) => x.id === r.model)?.label ?? r.model} · {r.size} · {extOf(r.blob).toUpperCase()}
                </p>
                <div className="flex flex-wrap gap-1">
                  <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={() => download(r.blob, `${slugify(r.prompt)}.${extOf(r.blob)}`)}>
                    <Download size={14} aria-hidden="true" />
                    {c.download}
                  </Button>
                  <IconButton size="sm" label={t.copyImage} onClick={() => copyImage(r)}>
                    <Copy size={14} aria-hidden="true" />
                  </IconButton>
                  <IconButton size="sm" label={t.reuse} onClick={() => setPrompt(r.prompt)}>
                    <RefreshCw size={14} aria-hidden="true" />
                  </IconButton>
                  <IconButton
                    size="sm"
                    label={c.remove}
                    onClick={() => {
                      URL.revokeObjectURL(r.url);
                      setResults((x) => x.filter((y) => y.id !== r.id));
                    }}
                  >
                    <Trash2 size={14} aria-hidden="true" />
                  </IconButton>
                </div>
              </figcaption>
            </figure>
          ))}
        </div>
      </section>
      <p className="text-xs text-text-tertiary">{t.privacy}</p>
    </div>
  );
}
