"use client";
// Chat with image: ask a small open vision-language model (SmolVLM, Apache-2.0) about your photos, screenshots and
// documents: describe them, write alt text, read the text, count things, follow-up questions, several images in one
// chat. The model downloads once into the browser's storage and runs in a worker on the GPU (WebGPU) or the CPU;
// images and questions never leave the device. Answers stream in and can be stopped or copied.
import { useCallback, useEffect, useRef, useState, type KeyboardEvent as RKeyboardEvent } from "react";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { ImagePlus, Send, Square, Trash2, X } from "@/components/icons";
import { Check, ChipGroup, CopyButton, ErrorText, FileDrop, Panel, fmt, formatBytes, useUrlState, type ToolProps } from "./kit";
import { isReady, probeHw, removeRepos, type Hw } from "./_kit-ai-image/local";
import { IMAGE_MAX, VLM_MODELS, vlmVariant, type Turn, type VlmId } from "./_kit-ai-image/vlm/model";
import type { VisionChat } from "./_kit-ai-image/vlm/client";

type Img = { id: string; blob: Blob; url: string; name: string };
type Msg = Turn & { meta?: { tokens: number; ms: number }; stopped?: boolean };
type ModelState = { phase: "unknown" | "absent" | "downloading" | "loading" | "ready"; loaded: number; total: number; device?: "webgpu" | "wasm"; cached?: boolean };
type Preset = "describe" | "alt" | "read" | "count" | "tags";

const MAX_NEW = 512;
let imgSeq = 1;

/** A copy of the image at most IMAGE_MAX on its long side (the model never uses more), as JPEG or PNG. */
async function prepare(f: Blob, name: string): Promise<Img> {
  const bmp = await createImageBitmap(f, { imageOrientation: "from-image" } as ImageBitmapOptions);
  const k = Math.min(1, IMAGE_MAX / Math.max(bmp.width, bmp.height));
  let blob: Blob = f;
  if (k < 1 || !/^image\/(png|jpeg|webp)$/.test(f.type)) {
    const cv = document.createElement("canvas");
    cv.width = Math.max(1, Math.round(bmp.width * k));
    cv.height = Math.max(1, Math.round(bmp.height * k));
    const g = cv.getContext("2d")!;
    g.imageSmoothingQuality = "high";
    g.drawImage(bmp, 0, 0, cv.width, cv.height);
    const type = f.type === "image/png" ? "image/png" : "image/jpeg";
    blob = await new Promise<Blob>((res, rej) => cv.toBlob((b) => (b ? res(b) : rej(new Error("encode"))), type, 0.92));
  }
  bmp.close?.();
  return { id: `i${imgSeq++}`, blob, url: URL.createObjectURL(blob), name };
}

function sampleImage(): Promise<File> {
  const W = 1100,
    H = 760;
  const cv = document.createElement("canvas");
  cv.width = W;
  cv.height = H;
  const g = cv.getContext("2d")!;
  const desk = g.createLinearGradient(0, 0, W, H);
  desk.addColorStop(0, "#c89b6d");
  desk.addColorStop(1, "#a87b4f");
  g.fillStyle = desk;
  g.fillRect(0, 0, W, H);
  // A sticky note with a shopping list.
  g.save();
  g.translate(170, 140);
  g.rotate(-0.05);
  g.fillStyle = "rgba(0,0,0,0.18)";
  g.fillRect(10, 12, 420, 420);
  g.fillStyle = "#fde68a";
  g.fillRect(0, 0, 420, 420);
  g.fillStyle = "#1f2937";
  g.font = "bold 40px sans-serif";
  g.fillText("Shopping list", 34, 74);
  g.font = "34px sans-serif";
  ["Milk", "Eggs", "Bread", "Apples"].forEach((s, i) => g.fillText(`- ${s}`, 40, 150 + i * 62));
  g.restore();
  // Three apples and a mug.
  for (const [x, y] of [[700, 260], [820, 300], [760, 390]]) {
    const a = g.createRadialGradient(x - 18, y - 18, 6, x, y, 62);
    a.addColorStop(0, "#ff6b6b");
    a.addColorStop(1, "#b91c1c");
    g.fillStyle = a;
    g.beginPath();
    g.arc(x, y, 58, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = "#4b2e14";
    g.lineWidth = 6;
    g.beginPath();
    g.moveTo(x, y - 52);
    g.lineTo(x + 6, y - 78);
    g.stroke();
  }
  g.fillStyle = "#f8fafc";
  g.beginPath();
  g.roundRect(640, 500, 170, 190, 16);
  g.fill();
  g.strokeStyle = "#f8fafc";
  g.lineWidth = 22;
  g.beginPath();
  g.arc(815, 590, 46, -Math.PI / 2, Math.PI / 2);
  g.stroke();
  g.fillStyle = "#6b3f1d";
  g.beginPath();
  g.ellipse(725, 512, 74, 14, 0, 0, Math.PI * 2);
  g.fill();
  return new Promise((res) => cv.toBlob((b) => res(new File([b!], "desk-sample.jpg", { type: "image/jpeg" })), "image/jpeg", 0.92));
}

export default function ChatWithImage({ t, c }: ToolProps) {
  const [modelId, setModelId] = useState<VlmId>("smolvlm-256m");
  const [detail, setDetail] = useState(false);
  useUrlState({
    model: { value: modelId, set: (v) => (v === "smolvlm-256m" || v === "smolvlm-500m") && setModelId(v), default: "smolvlm-256m" },
    detail: { value: detail, set: setDetail, default: false },
  });
  const [hw, setHw] = useState<Hw | null>(null);
  const [model, setModel] = useState<ModelState>({ phase: "unknown", loaded: 0, total: 0 });
  const [imgs, setImgs] = useState<Img[]>([]);
  const [focus, setFocus] = useState(0);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const chat = useRef<VisionChat | null>(null);
  const list = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const addInput = useRef<HTMLInputElement>(null);

  const spec = VLM_MODELS[modelId];
  const variant = hw ? vlmVariant(spec, hw) : null;
  const ready = model.phase === "ready";

  const worker = useCallback(async () => {
    if (!chat.current) {
      const { VisionChat } = await import("./_kit-ai-image/vlm/client");
      chat.current = new VisionChat();
    }
    return chat.current;
  }, []);
  useEffect(() => () => chat.current?.terminate(), []);
  useEffect(() => {
    probeHw().then(setHw);
  }, []);
  // Free the object URLs of removed images.
  const urls = useRef(new Set<string>());
  useEffect(() => {
    for (const u of urls.current) if (!imgs.some((i) => i.url === u)) URL.revokeObjectURL(u);
    urls.current = new Set(imgs.map((i) => i.url));
  }, [imgs]);

  useEffect(() => {
    if (!hw) return;
    let off = false;
    const v = vlmVariant(VLM_MODELS[modelId], hw);
    setModel({ phase: "unknown", loaded: 0, total: v.bytes });
    isReady(VLM_MODELS[modelId].repo, VLM_MODELS[modelId].rev, v.tag).then((cached) => !off && setModel({ phase: "absent", loaded: 0, total: v.bytes, cached }));
    return () => {
      off = true;
    };
  }, [hw, modelId]);

  const failMsg = useCallback(
    (kind?: string) => (kind === "network" ? t.errNetwork : kind === "memory" ? t.errMemory : kind === "space" ? t.errSpace : kind === "tooLong" ? t.errTooLong : t.errOther),
    [t],
  );

  const loadModel = useCallback(async () => {
    if (!variant) return;
    setErr("");
    const w = await worker();
    setModel((m) => ({ ...m, phase: "downloading", loaded: 0, total: variant.bytes }));
    try {
      const device = await w.load(
        modelId,
        variant,
        (loaded, total) => setModel((m) => ({ ...m, phase: "downloading", loaded, total: total || m.total })),
        () => setModel((m) => ({ ...m, phase: "loading" })),
      );
      setModel((m) => ({ ...m, phase: "ready", device, cached: true }));
    } catch (e) {
      const kind = (e as { kind?: string }).kind;
      setModel((m) => ({ ...m, phase: "absent" }));
      if (kind !== "paused") setErr(failMsg(kind));
    }
  }, [variant, worker, modelId, failMsg]);

  // A model already on this device loads as soon as there is an image.
  useEffect(() => {
    if (imgs.length && model.cached && model.phase === "absent" && variant) loadModel();
  }, [imgs.length, model.cached, model.phase, variant, loadModel]);

  const removeModel = async () => {
    chat.current?.terminate();
    chat.current = null;
    await removeRepos([spec.repo]);
    setModel({ phase: "absent", loaded: 0, total: variant?.bytes ?? 0, cached: false });
  };

  const addFiles = useCallback(
    async (files: File[]) => {
      setErr("");
      const out: Img[] = [];
      for (const f of files) {
        try {
          out.push(await prepare(f, f.name));
        } catch {
          setErr(t.errImage);
        }
      }
      if (!out.length) return;
      setImgs((cur) => {
        setFocus(cur.length + out.length - 1);
        return [...cur, ...out];
      });
    },
    [t.errImage],
  );

  // Keep the newest message in view while an answer streams.
  useEffect(() => {
    const el = list.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [msgs]);

  const attached = new Set(msgs.flatMap((m) => m.images));
  const lastAttached = [...msgs].reverse().find((m) => m.images.length)?.images.at(-1);

  const ask = useCallback(
    async (text: string) => {
      const q = text.trim();
      if (!q || busy || !ready || !imgs.length) return;
      setErr("");
      // New images go with this question; an older image picked again is attached again so "this image" means it.
      let ids = imgs.filter((i) => !attached.has(i.id)).map((i) => i.id);
      const f = imgs[focus];
      if (!ids.length && f && f.id !== lastAttached) ids = [f.id];
      else if (ids.length && f && !ids.includes(f.id) && attached.has(f.id)) ids = [...ids, f.id];
      const history: Msg[] = [...msgs.filter((m) => m.text.trim() || m.role === "user"), { role: "user", text: q, images: ids }];
      setMsgs([...history, { role: "assistant", text: "", images: [] }]);
      setInput("");
      setBusy(true);
      try {
        const w = await worker();
        const r = await w.generate(
          history.map(({ role, text, images }) => ({ role, text, images })),
          imgs.filter((i) => history.some((m) => m.images.includes(i.id))).map((i) => ({ id: i.id, blob: i.blob })),
          detail,
          MAX_NEW,
          (s) => setMsgs((cur) => [...cur.slice(0, -1), { ...cur[cur.length - 1], text: s }]),
        );
        setMsgs((cur) => [...cur.slice(0, -1), { ...cur[cur.length - 1], text: r.text, meta: { tokens: r.tokens, ms: r.ms } }]);
      } catch (e) {
        const kind = (e as { kind?: string }).kind;
        setMsgs((cur) => (cur[cur.length - 1]?.text ? cur : cur.slice(0, -2)));
        if (kind === "tooLong") setInput(q);
        setErr(failMsg(kind));
      } finally {
        setBusy(false);
        field.current?.focus();
      }
    },
    [busy, ready, imgs, focus, msgs, attached, lastAttached, worker, detail, failMsg],
  );

  const stop = () => {
    chat.current?.stop();
    setMsgs((cur) => (cur.length ? [...cur.slice(0, -1), { ...cur[cur.length - 1], stopped: true }] : cur));
  };

  const presets: { id: Preset; label: string; prompt: string }[] = [
    { id: "describe", label: t.presetDescribe, prompt: t.promptDescribe },
    { id: "alt", label: t.presetAlt, prompt: t.promptAlt },
    { id: "read", label: t.presetRead, prompt: t.promptRead },
    { id: "count", label: t.presetCount, prompt: t.promptCount },
    { id: "tags", label: t.presetTags, prompt: t.promptTags },
  ];

  const onKey = (e: RKeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      ask(input);
    }
  };

  const removeImage = (i: number) => {
    const im = imgs[i];
    if (!im) return;
    if (attached.has(im.id)) return;
    chat.current?.forget([im.id]);
    setImgs((cur) => cur.filter((_, j) => j !== i));
    setFocus((f) => Math.max(0, Math.min(f >= i ? f - 1 : f, imgs.length - 2)));
  };
  const newChat = (keepImages: boolean) => {
    if (busy) stop();
    setMsgs([]);
    setErr("");
    if (!keepImages) {
      chat.current?.forget(imgs.map((i) => i.id));
      setImgs([]);
      setFocus(0);
    }
  };

  const sizeLabel = variant ? formatBytes(variant.bytes) : "";
  const deviceLabel = model.device === "webgpu" ? t.backendGpu : t.backendCpu;
  const pct = (x: number) => Math.round(x * 100);

  const modelChips = (
    <div className="space-y-2">
      <ChipGroup
        label={t.model}
        showLabel
        value={modelId}
        onChange={(v) => !busy && setModelId(v as VlmId)}
        options={[
          { value: "smolvlm-256m", label: t.model256 },
          { value: "smolvlm-500m", label: t.model500 },
        ]}
      />
      <p className="text-xs text-text-tertiary">
        {modelId === "smolvlm-256m" ? t.model256Hint : t.model500Hint}
        {hw && !hw.webgpu && ` ${t.noGpu}`}
      </p>
      <Check label={t.detail} v={detail} set={setDetail} />
      <p className="text-xs text-text-tertiary">{t.detailHint}</p>
    </div>
  );

  const modelPanel =
    model.phase !== "ready" ? (
      <Panel className="space-y-2">
        <h2 className="text-sm font-semibold text-text-primary">{t.modelTitle}</h2>
        {model.phase === "downloading" || model.phase === "loading" ? (
          <>
            <p className="text-sm text-text-secondary" aria-live="polite">
              {model.phase === "loading" ? t.modelLoading : fmt(t.modelProgress, { loaded: formatBytes(model.loaded), total: formatBytes(model.total || variant?.bytes || 0) })}
            </p>
            <div className="h-1.5 overflow-hidden rounded-full bg-surface-muted" aria-hidden="true">
              <div className="h-full rounded-full bg-brand-primary transition-[width] motion-reduce:transition-none" style={{ width: `${model.phase === "loading" ? 100 : pct(model.loaded / (model.total || 1))}%` }} />
            </div>
            {model.phase === "downloading" && (
              <Button type="button" size="sm" variant="secondary" onClick={() => chat.current?.pause()}>
                {t.modelPause}
              </Button>
            )}
          </>
        ) : (
          <>
            <p className="text-sm text-text-secondary">{fmt(t.modelNeeded, { name: spec.name, size: sizeLabel, licence: spec.licence })}</p>
            <Button type="button" size="sm" onClick={loadModel} disabled={model.phase === "unknown"}>
              {t.modelDownload} ({sizeLabel})
            </Button>
          </>
        )}
      </Panel>
    ) : null;

  if (!imgs.length)
    return (
      <div className="space-y-4">
        <FileDrop accept="image/jpeg,image/png,image/webp,image/avif,image/bmp,image/gif" multiple onFiles={addFiles} c={c} hint={t.hint} sample={async () => [await sampleImage()]} />
        <ErrorText variant="panel" msg={err} />
        <Panel className="space-y-3">{modelChips}</Panel>
        {modelPanel}
        <p className="text-xs text-text-tertiary">{t.privacy}</p>
      </div>
    );

  const cur = imgs[Math.min(focus, imgs.length - 1)];
  const canAsk = ready && !busy;

  return (
    <div className="space-y-4">
      <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <Panel className="min-w-0 space-y-3">
          <div className="flex min-h-48 items-center justify-center overflow-hidden rounded-lg bg-surface-section">
            {cur && <img src={cur.url} alt={cur.name} className="max-h-[50vh] max-w-full object-contain" />}
          </div>
          <div className="flex flex-wrap items-center gap-2" role="list" aria-label={t.images}>
            {imgs.map((im, i) => (
              <div key={im.id} role="listitem" className="relative">
                <button
                  type="button"
                  className={`block h-14 w-14 overflow-hidden rounded-md border-2 ${i === focus ? "border-brand-primary" : "border-transparent"}`}
                  aria-pressed={i === focus}
                  aria-label={fmt(t.showImage, { n: i + 1 })}
                  onClick={() => setFocus(i)}
                >
                  <img src={im.url} alt="" className="h-full w-full object-cover" />
                </button>
                {!attached.has(im.id) && (
                  <IconButton label={fmt(t.removeImage, { n: i + 1 })} variant="secondary" size="sm" className="absolute -end-2 -top-2 h-6 w-6" onClick={() => removeImage(i)}>
                    <X size={12} />
                  </IconButton>
                )}
              </div>
            ))}
            <IconButton label={t.addImage} variant="secondary" size="md" onClick={() => addInput.current?.click()}>
              <ImagePlus size={18} />
            </IconButton>
            <input
              ref={addInput}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/avif,image/bmp,image/gif"
              multiple
              className="sr-only"
              tabIndex={-1}
              aria-hidden="true"
              onChange={(e) => {
                addFiles(Array.from(e.target.files ?? []));
                e.target.value = "";
              }}
            />
          </div>
          <p className="text-xs text-text-tertiary">{t.imagesHint}</p>
        </Panel>

        <Panel className="flex min-w-0 flex-col gap-3">
          <div ref={list} className="max-h-[55vh] min-h-48 space-y-3 overflow-y-auto" aria-live="polite" aria-busy={busy}>
            {!msgs.length && <p className="text-sm text-text-tertiary">{ready ? t.empty : t.emptyNoModel}</p>}
            {msgs.map((m, i) =>
              m.role === "user" ? (
                <div key={i} className="ms-8 flex flex-col items-end gap-1">
                  {!!m.images.length && (
                    <div className="flex gap-1">
                      {m.images.map((id) => {
                        const im = imgs.find((x) => x.id === id);
                        return im ? <img key={id} src={im.url} alt="" className="h-10 w-10 rounded object-cover" /> : null;
                      })}
                    </div>
                  )}
                  <p className="whitespace-pre-wrap break-words rounded-2xl rounded-ee-sm bg-brand-primary px-3 py-2 text-sm text-brand-on-primary" dir="auto">
                    {m.text}
                  </p>
                </div>
              ) : (
                <div key={i} className="me-8 space-y-1">
                  <div className="whitespace-pre-wrap break-words rounded-2xl rounded-es-sm bg-surface-section px-3 py-2 text-sm text-text-primary" dir="auto">
                    {m.text || (busy && i === msgs.length - 1 ? <span className="animate-pulse motion-reduce:animate-none">{t.thinking}</span> : "")}
                  </div>
                  {!!m.text && !(busy && i === msgs.length - 1) && (
                    <div className="flex flex-wrap items-center gap-2 text-xs text-text-tertiary">
                      <CopyButton text={m.text} c={c} />
                      {m.meta && <span dir="ltr">{fmt(t.speed, { tokens: m.meta.tokens, s: (m.meta.ms / 1000).toFixed(1) })}</span>}
                      {m.stopped && <span>{t.stopped}</span>}
                    </div>
                  )}
                </div>
              ),
            )}
          </div>

          <div className="flex flex-wrap gap-1.5">
            {presets.map((p) => (
              <Button key={p.id} type="button" size="sm" variant="secondary" disabled={!canAsk} onClick={() => ask(p.prompt)}>
                {p.label}
              </Button>
            ))}
          </div>
          <div className="flex items-end gap-2">
            <label className="min-w-0 flex-1">
              <span className="sr-only">{t.question}</span>
              <textarea
                ref={field}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={onKey}
                rows={2}
                dir="auto"
                placeholder={ready ? t.placeholder : t.emptyNoModel}
                className="block w-full resize-y rounded-lg border border-border bg-surface-card px-3 py-2 text-sm text-text-primary placeholder:text-text-tertiary focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary"
              />
            </label>
            {busy ? (
              <IconButton label={t.stop} variant="secondary" size="lg" onClick={stop}>
                <Square size={16} />
              </IconButton>
            ) : (
              <Button type="button" size="lg" className="gap-1.5" disabled={!canAsk || !input.trim()} onClick={() => ask(input)}>
                <Send size={16} className="rtl:-scale-x-100" aria-hidden="true" />
                <span className="max-sm:sr-only">{t.send}</span>
              </Button>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" size="sm" variant="ghost" disabled={!msgs.length} onClick={() => newChat(true)}>
              {t.clearChat}
            </Button>
            <Button type="button" size="sm" variant="ghost" className="gap-1" onClick={() => newChat(false)}>
              <Trash2 size={14} aria-hidden="true" />
              {t.newChat}
            </Button>
          </div>
        </Panel>
      </div>

      <ErrorText variant="panel" msg={err} />
      {modelPanel}
      <Panel className="space-y-3">
        {modelChips}
        {ready && (
          <p className="text-xs text-text-tertiary">
            {fmt(t.modelReady, { name: spec.name, device: deviceLabel, size: sizeLabel })}{" "}
            <button type="button" className="underline underline-offset-2" onClick={removeModel} disabled={busy}>
              {t.modelDelete}
            </button>
          </p>
        )}
      </Panel>
      <p className="text-xs text-text-tertiary">{t.privacy}</p>
    </div>
  );
}
