"use client";
// One page per hash algorithm, same UI: text (UTF-8, hex or Base64 input) or a file streamed in chunks,
// optional HMAC, hex/Base64 output, a per-line mode and a compare box. Strings: see the shared keys in
// the pack's en.json (every hash tool carries the same set plus its own `note`).
import { useEffect, useRef, useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Check, Controls, CopyButton, DownloadButton, ErrorText, Field, FileDrop, Segmented, Stat, Stats, fmt, formatBytes, type ToolProps } from "../kit";
import { ALGOS, create, fromB64, fromHex, toB64, toHex, utf16le, type AlgoId } from "./hashers";

type Enc = "utf8" | "hex" | "b64";
type Out = "hex" | "HEX" | "b64" | "dec";
const CHUNK = 4 * 1024 * 1024;

function decode(s: string, enc: Enc): Uint8Array | null {
  if (enc === "hex") return fromHex(s);
  if (enc === "b64") return fromB64(s);
  return new TextEncoder().encode(s);
}

export function HashTool({ t, c, variants, sample = "Hello, world!", checksum = false }: ToolProps & { variants: AlgoId[]; sample?: string; checksum?: boolean }) {
  const [algo, setAlgo] = useState<AlgoId>(variants[0]);
  const [mode, setMode] = useState<"text" | "file">("text");
  const [text, setText] = useState(sample);
  const [enc, setEnc] = useState<Enc>("utf8");
  const [perLine, setPerLine] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [useHmac, setUseHmac] = useState(false);
  const [key, setKey] = useState("");
  const [keyEnc, setKeyEnc] = useState<Enc>("utf8");
  const [out, setOut] = useState<Out>("hex");
  const [expected, setExpected] = useState("");
  const [res, setRes] = useState<{ digests: Uint8Array[]; lines: string[]; bytes: number; ms: number } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const run = useRef(0);

  const spec = ALGOS[algo];
  const ntlm = algo === "ntlm";
  const hmacOn = useHmac && spec.hmac;

  useEffect(() => {
    const id = ++run.current;
    const live = () => id === run.current;
    const timer = setTimeout(async () => {
      setErr(null);
      try {
        const k = hmacOn ? decode(key, keyEnc) : null;
        if (hmacOn && !k) throw new Error(t.badKey);
        const t0 = performance.now();
        if (mode === "file") {
          if (!file) return setRes(null);
          const h = await create(algo, k);
          setProgress(0);
          for (let o = 0; o < file.size; o += CHUNK) {
            h.update(new Uint8Array(await file.slice(o, o + CHUNK).arrayBuffer()));
            if (!live()) return;
            setProgress((o + CHUNK) / file.size);
            await new Promise((r) => setTimeout(r, 0));
          }
          const d = h.digest();
          if (!live()) return;
          setProgress(null);
          return setRes({ digests: [d], lines: [file.name], bytes: file.size, ms: performance.now() - t0 });
        }
        const lines = perLine ? text.split(/\r?\n/).filter((l) => l.length) : [text];
        const digests: Uint8Array[] = [];
        let bytes = 0;
        for (const line of lines) {
          const data = ntlm ? utf16le(line) : decode(enc === "utf8" ? line : line.trim(), enc);
          if (!data) throw new Error(enc === "hex" ? t.badHex : t.badB64);
          bytes += data.length;
          const h = await create(algo, k);
          h.update(data);
          digests.push(h.digest());
        }
        if (live()) setRes({ digests, lines, bytes, ms: performance.now() - t0 });
      } catch (e) {
        if (!live()) return;
        setProgress(null);
        setRes(null);
        setErr((e as Error).message || c.error);
      }
    }, 120);
    return () => clearTimeout(timer);
  }, [algo, mode, text, enc, perLine, file, hmacOn, key, keyEnc, ntlm, t, c.error]);

  const show = (d: Uint8Array) => {
    if (out === "b64") return toB64(d);
    if (out === "dec") return String(new DataView(d.buffer, d.byteOffset, d.byteLength).getUint32(0));
    return toHex(d, out === "HEX");
  };
  const values = res?.digests.map(show) ?? [];
  // Hex compares case-insensitively; Base64 is case-sensitive.
  const norm = (v: string) => (out === "b64" ? v : v.replace(/^0x/i, "").toLowerCase());
  const exp = norm(expected.trim());
  const same = (v: string) => !!exp && norm(v) === exp;
  const matchAny = values.some(same);
  const label = hmacOn ? `HMAC-${spec.label}` : spec.label;
  const many = values.length > 1;
  const listText = many ? values.map((v, i) => `${v}  ${res!.lines[i]}`).join("\n") : values[0] ?? "";

  const encOpts = [
    { value: "utf8", label: t.encUtf8 },
    { value: "hex", label: t.encHex },
    { value: "b64", label: "Base64" },
  ];

  return (
    <div className="space-y-4">
      <Controls>
        {variants.length > 1 && (
          <Field label={t.algorithm}>
            <Segmented value={algo} onChange={setAlgo} options={variants.map((v) => ({ value: v, label: ALGOS[v].label }))} label={t.algorithm} />
          </Field>
        )}
        <Field label={t.source}>
          <Segmented value={mode} onChange={setMode} options={[{ value: "text", label: t.text }, { value: "file", label: t.file }]} label={t.source} />
        </Field>
        {mode === "text" && !ntlm && <Select label={t.inputAs} containerClassName="w-full sm:w-40" value={enc} onChange={(v) => setEnc(v as Enc)} options={encOpts} />}
        <Select
          label={t.outputAs}
          containerClassName="w-full sm:w-48"
          value={out}
          onChange={(v) => setOut(v as Out)}
          options={[{ value: "hex", label: t.hexLower }, { value: "HEX", label: t.hexUpper }, { value: "b64", label: "Base64" }, ...(checksum ? [{ value: "dec", label: t.decimal }] : [])]}
        />
        {mode === "text" && <Check label={t.perLine} v={perLine} set={setPerLine} />}
        {spec.hmac && <Check label={t.hmac} v={useHmac} set={setUseHmac} />}
      </Controls>

      {hmacOn && (
        <div className="panel grid gap-3 sm:grid-cols-[1fr_auto]">
          <Input label={t.key} value={key} onChange={(e) => setKey(e.target.value)} placeholder={t.keyPlaceholder} dir="ltr" className="font-mono" spellCheck={false} />
          <Select label={t.keyAs} containerClassName="w-full sm:w-40" value={keyEnc} onChange={(v) => setKeyEnc(v as Enc)} options={encOpts} />
        </div>
      )}

      {mode === "text" ? (
        <textarea className="field min-h-36 resize-y font-mono text-[13px]" dir="auto" value={text} onChange={(e) => setText(e.target.value)} placeholder={t.placeholder} aria-label={c.input} spellCheck={false} />
      ) : (
        <div className="space-y-2">
          <FileDrop c={c} onFiles={(f) => setFile(f[0] ?? null)} compact={!!file} hint={t.fileHint} />
          {file && (
            <p className="text-sm text-text-secondary" dir="auto">
              {file.name} · {formatBytes(file.size)}
              {progress !== null && ` · ${c.processing} ${Math.min(100, Math.round(progress * 100))}%`}
            </p>
          )}
        </div>
      )}

      <ErrorText msg={err} />

      {res && !many && (
        <div className={`flex min-w-0 items-center gap-3 rounded-xl border bg-surface-card p-4 shadow-xs ${matchAny ? "border-semantic-success" : "border-border"}`}>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2 text-xs text-text-secondary">
              {label}
              {matchAny && <Badge variant="success">{t.match}</Badge>}
            </div>
            <output className="block break-all font-mono text-[15px] text-text-primary" dir="ltr" aria-live="polite">
              {values[0]}
            </output>
          </div>
          <CopyButton text={values[0]} c={c} />
        </div>
      )}

      {res && many && (
        <div className="min-w-0">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm font-medium text-text-primary">{fmt(t.linesHashed, { n: values.length, algo: label })}</span>
            <div className="flex gap-1.5">
              <DownloadButton data={listText} filename={`${algo}-hashes.txt`} c={c} />
              <CopyButton text={values.join("\n")} c={c} />
            </div>
          </div>
          <div className="max-h-96 overflow-auto rounded-xl border border-border bg-surface-section">
            <table className="w-full text-start text-[13px]">
              <tbody>
                {values.map((v, i) => (
                  <tr key={i} className={`border-b border-border last:border-0 ${same(v) ? "bg-brand-primary-light" : ""}`}>
                    <td className="max-w-40 truncate px-3 py-1.5 text-text-secondary" dir="auto">
                      {res.lines[i]}
                    </td>
                    <td className="break-all px-3 py-1.5 font-mono text-text-primary" dir="ltr">
                      {v}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {res && (
        <Stats>
          <Stat label={t.digestSize} value={fmt(t.bitsBytes, { bits: spec.bits, bytes: spec.bits / 8 })} />
          <Stat label={t.inputSize} value={formatBytes(res.bytes)} />
          <Stat label={t.hexLength} value={fmt(t.chars, { n: spec.bits / 4 })} />
          <Stat label={t.time} value={`${res.ms < 10 ? res.ms.toFixed(1) : Math.round(res.ms)} ms`} />
        </Stats>
      )}

      <div className="panel">
        <Input label={t.compare} value={expected} onChange={(e) => setExpected(e.target.value)} placeholder={t.comparePlaceholder} dir="ltr" className="font-mono" spellCheck={false} />
        {exp && res && <p className={`mt-2 text-sm ${matchAny ? "text-semantic-success" : "text-semantic-error"}`}>{matchAny ? t.compareOk : t.compareNo}</p>}
      </div>

      {t.note && <p className="text-xs text-text-tertiary">{ntlm && t.ntlmNote ? t.ntlmNote : t.note}</p>}
    </div>
  );
}
