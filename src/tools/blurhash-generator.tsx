"use client";
import { useEffect, useMemo, useState } from "react";
import { NumberField } from "@/components/ui/NumberField";
import { Controls, CopyButton, DownloadButton, ErrorText, Field, FileDrop, Panel, PaneHeader, Segmented, Stat, Stats, baseName, type ToolProps } from "./kit";
import { CodeOut, Sl, imagePixels, loadImage, useObjectUrl } from "./_frontend/ui";

type BH = typeof import("blurhash");
let lib: Promise<BH> | null = null;
const getLib = () => (lib ??= import("blurhash"));

/** Decode a hash into a canvas of w x h. */
function render(bh: BH, hash: string, w: number, h: number, punch: number) {
  const px = bh.decode(hash, w, h, punch);
  const cv = document.createElement("canvas");
  cv.width = w;
  cv.height = h;
  const ctx = cv.getContext("2d")!;
  const id = ctx.createImageData(w, h);
  id.data.set(px);
  ctx.putImageData(id, 0, 0);
  return cv;
}

/** Average colour = the DC component of the hash (characters 2-5). */
function avgColor(hash: string) {
  const ch = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz#$%*+,-.:;=?@[]^_{|}~";
  let v = 0;
  for (const x of hash.slice(2, 6)) v = v * 83 + ch.indexOf(x);
  return "#" + [(v >> 16) & 255, (v >> 8) & 255, v & 255].map((n) => n.toString(16).padStart(2, "0")).join("");
}

function Encode({ t, c }: ToolProps) {
  const [file, setFile] = useState<File | null>(null);
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [cx, setCx] = useState(4);
  const [cy, setCy] = useState(3);
  const [auto, setAuto] = useState(true);
  const [hash, setHash] = useState("");
  const [lqip, setLqip] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const src = useObjectUrl(file);

  useEffect(() => {
    if (!src) return;
    loadImage(src).then(setImg, () => setErr(t.badImage));
  }, [src, t.badImage]);

  useEffect(() => {
    if (!img || !auto) return;
    const r = Math.min(2.25, Math.max(1 / 2.25, img.naturalWidth / img.naturalHeight));
    setCx(Math.max(2, Math.min(9, Math.round(4 * Math.sqrt(r)))));
    setCy(Math.max(2, Math.min(9, Math.round(4 / Math.sqrt(r)))));
  }, [img, auto]);

  useEffect(() => {
    if (!img) return;
    let live = true;
    getLib().then((bh) => {
      if (!live) return;
      try {
        const px = imagePixels(img, 64);
        const h = bh.encode(px.data, px.width, px.height, cx, cy);
        setHash(h);
        const r = img.naturalWidth / img.naturalHeight;
        const w = r >= 1 ? 32 : Math.max(4, Math.round(32 * r));
        const hh = r >= 1 ? Math.max(4, Math.round(32 / r)) : 32;
        setLqip(render(bh, h, w, hh, 1).toDataURL("image/png"));
        setErr(null);
      } catch (e) {
        setErr(e instanceof Error ? e.message : String(e));
      }
    });
    return () => {
      live = false;
    };
  }, [img, cx, cy]);

  const ar = img ? `${img.naturalWidth} / ${img.naturalHeight}` : "1";
  const css = lqip ? `.placeholder {\n  aspect-ratio: ${ar};\n  background-color: ${avgColor(hash)};\n  background-image: url("${lqip}");\n  background-size: cover;\n}` : "";

  return (
    <div className="space-y-4">
      <FileDrop c={c} accept="image/*" compact={!!file} onFiles={(f) => setFile(f[0])} hint={t.dropHint} />
      <ErrorText msg={err} />
      {img && (
        <>
          <Controls>
            <div className="w-52">
              <Sl label={t.compX} v={cx} set={(v) => (setCx(v), setAuto(false))} min={1} max={9} />
            </div>
            <div className="w-52">
              <Sl label={t.compY} v={cy} set={(v) => (setCy(v), setAuto(false))} min={1} max={9} />
            </div>
            <p className="max-w-xs text-xs text-text-tertiary">{t.compHint}</p>
          </Controls>
          {hash && (
            <Panel className="space-y-2">
              <PaneHeader label={t.hash}>
                <CopyButton text={hash} c={c} />
              </PaneHeader>
              <p className="break-all rounded-xl bg-surface-section p-3 font-mono text-sm text-text-primary" dir="ltr">
                {hash}
              </p>
            </Panel>
          )}
          <Stats>
            <Stat label={t.length} value={`${hash.length} ${t.chars}`} />
            <Stat label={t.average} value={hash ? <span className="inline-flex items-center gap-2"><span className="h-4 w-4 rounded-sm border border-border" style={{ background: avgColor(hash) }} />{avgColor(hash)}</span> : ""} />
            <Stat label={t.lqipSize} value={lqip ? `${lqip.length.toLocaleString()} B` : ""} />
            <Stat label={t.dimensions} value={`${img.naturalWidth} x ${img.naturalHeight}`} />
          </Stats>
          <div className="grid gap-4 md:grid-cols-2">
            <figure className="space-y-1">
              <figcaption className="text-xs text-text-tertiary">{t.original}</figcaption>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={src!} alt={t.original} className="w-full rounded-2xl border border-border object-cover" style={{ aspectRatio: ar }} />
            </figure>
            <figure className="space-y-1">
              <figcaption className="text-xs text-text-tertiary">{t.placeholder}</figcaption>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {lqip && <img src={lqip} alt={t.placeholder} className="w-full rounded-2xl border border-border object-cover" style={{ aspectRatio: ar }} />}
            </figure>
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <CodeOut c={c} label={t.dataUri} code={lqip} maxH="max-h-40" />
            <CodeOut c={c} label="CSS" code={css} maxH="max-h-40" />
          </div>
          <div className="flex justify-end">
            <DownloadButton data={lqip ? dataUriBlob(lqip) : null} filename={`${baseName(file!.name)}-placeholder.png`} c={c} />
          </div>
        </>
      )}
    </div>
  );
}

function dataUriBlob(uri: string) {
  const [head, b64] = uri.split(",");
  const bin = atob(b64);
  const u = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return new Blob([u], { type: head.slice(5).split(";")[0] });
}

function Decode({ t, c }: ToolProps) {
  const [hash, setHash] = useState("LEHV6nWB2yk8pyo0adR*.7kCMdnj");
  const [w, setW] = useState(320);
  const [h, setH] = useState(240);
  const [punch, setPunch] = useState(1);
  const [bh, setBh] = useState<BH | null>(null);
  useEffect(() => {
    getLib().then(setBh);
  }, []);
  const out = useMemo(() => {
    if (!bh) return { err: null, uri: "" };
    const v = bh.isBlurhashValid(hash.trim());
    if (!v.result) return { err: v.errorReason ?? t.invalid, uri: "" };
    try {
      return { err: null, uri: render(bh, hash.trim(), Math.min(2000, Math.max(1, w)), Math.min(2000, Math.max(1, h)), punch).toDataURL("image/png") };
    } catch (e) {
      return { err: e instanceof Error ? e.message : String(e), uri: "" };
    }
  }, [bh, hash, w, h, punch, t.invalid]);
  return (
    <div className="space-y-4">
      <Field label={t.hash}>
        <textarea className="code-field min-h-20" rows={2} dir="ltr" value={hash} onChange={(e) => setHash(e.target.value)} aria-label={t.hash} spellCheck={false} />
      </Field>
      <ErrorText msg={out.err} />
      <Controls>
        <NumberField label={t.width} value={w} min={1} max={2000} suffix="px" onChange={(v) => v && setW(v)} className="w-32" />
        <NumberField label={t.height} value={h} min={1} max={2000} suffix="px" onChange={(v) => v && setH(v)} className="w-32" />
        <div className="w-52">
          <Sl label={t.punch} v={punch} set={setPunch} min={0.1} max={3} step={0.1} />
        </div>
      </Controls>
      {out.uri && (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={out.uri} alt={t.placeholder} width={w} height={h} className="max-w-full rounded-2xl border border-border" />
          <div className="flex flex-wrap gap-2">
            <DownloadButton data={dataUriBlob(out.uri)} filename="blurhash.png" c={c} variant="primary" />
            <CopyButton text={out.uri} c={c} />
            <span className="self-center text-xs text-text-tertiary">{t.copyUri}</span>
          </div>
        </>
      )}
    </div>
  );
}

export default function BlurhashGenerator(props: ToolProps) {
  const [tab, setTab] = useState<"enc" | "dec">("enc");
  return (
    <div className="space-y-4">
      <Segmented label={props.t.mode} value={tab} onChange={setTab} options={[{ value: "enc", label: props.t.encode }, { value: "dec", label: props.t.decode }]} />
      {tab === "enc" ? <Encode {...props} /> : <Decode {...props} />}
    </div>
  );
}
