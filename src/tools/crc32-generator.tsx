"use client";
import { useEffect, useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Check, Controls, CopyButton, ErrorText, Field, FileDrop, MoreOptions, Segmented, fmt, formatBytes, type ToolProps } from "./kit";
import { Adler32, CRCS, Crc } from "./_security-3/crc";
import { fromHex, readChunks, utf8 } from "./_security-3/bytes";

type Algo = { id: string; name: string; width: number };
const ALGOS: Algo[] = [...CRCS.map((s) => ({ id: s.id, name: s.name, width: s.width })), { id: "adler32", name: "Adler-32", width: 32 }];
const MAIN = new Set(["crc32", "crc32c", "adler32"]);

function engines(ids: string[]) {
  return ids.map((id) => {
    if (id === "adler32") return { id, e: new Adler32() };
    return { id, e: new Crc(CRCS.find((s) => s.id === id)!) };
  });
}

export default function Crc32Generator({ t, c }: ToolProps) {
  const [mode, setMode] = useState<"text" | "file">("text");
  const [text, setText] = useState("123456789");
  const [enc, setEnc] = useState<"utf8" | "hex">("utf8");
  const [file, setFile] = useState<File | null>(null);
  const [all, setAll] = useState(false);
  const [format, setFormat] = useState<"hex" | "HEX" | "0x" | "dec">("hex");
  const [expected, setExpected] = useState("");
  const [res, setRes] = useState<Record<string, number>>({});
  const [progress, setProgress] = useState<number | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const shown = ALGOS.filter((a) => all || MAIN.has(a.id));

  useEffect(() => {
    let live = true;
    setErr(null);
    const ids = ALGOS.map((a) => a.id);
    if (mode === "text") {
      const data = enc === "hex" ? fromHex(text) : utf8(text);
      if (!data) {
        setRes({});
        setErr(t.badHex);
        return;
      }
      const es = engines(ids);
      es.forEach(({ e }) => e.update(data));
      setRes(Object.fromEntries(es.map(({ id, e }) => [id, e.digest()])));
      return;
    }
    if (!file) return setRes({});
    const es = engines(ids);
    setProgress(0);
    readChunks(
      file,
      (b) => live && es.forEach(({ e }) => e.update(b)),
      (d) => live && setProgress(d),
    )
      .then(() => {
        if (!live) return;
        setRes(Object.fromEntries(es.map(({ id, e }) => [id, e.digest()])));
        setProgress(null);
      })
      .catch(() => live && (setErr(c.error), setProgress(null)));
    return () => {
      live = false;
    };
  }, [mode, text, enc, file, t.badHex, c.error]);

  const show = (a: Algo, v: number | undefined) => {
    if (v === undefined) return "";
    const digits = a.width / 4;
    const h = v.toString(16).padStart(digits, "0");
    return format === "hex" ? h : format === "HEX" ? h.toUpperCase() : format === "0x" ? "0x" + h.toUpperCase() : String(v);
  };
  const norm = (s: string) => s.trim().toLowerCase().replace(/^0x/, "");
  const exp = norm(expected);
  const matches = (a: Algo) => {
    const v = res[a.id];
    if (v === undefined || !exp) return false;
    return /^\d+$/.test(exp) && format === "dec" ? Number(exp) === v : parseInt(exp, 16) === v && /^[0-9a-f]+$/.test(exp);
  };
  const anyMatch = exp && ALGOS.some(matches);

  return (
    <div className="space-y-4">
      <Controls>
        <Field label={t.source}>
          <Segmented value={mode} onChange={setMode} label={t.source} options={[{ value: "text", label: t.text }, { value: "file", label: t.file }]} />
        </Field>
        {mode === "text" && (
          <Field label={t.inputAs}>
            <Segmented value={enc} onChange={setEnc} label={t.inputAs} options={[{ value: "utf8", label: "UTF-8" }, { value: "hex", label: t.hexBytes }]} />
          </Field>
        )}
        <Select
          label={t.format}
          containerClassName="w-48"
          value={format}
          onChange={(v) => setFormat(v as typeof format)}
          options={[
            { value: "hex", label: t.hexLower },
            { value: "HEX", label: t.hexUpper },
            { value: "0x", label: "0x1A2B3C4D" },
            { value: "dec", label: t.decimal },
          ]}
        />
        <Check label={t.showAll} v={all} set={setAll} />
      </Controls>

      {mode === "text" ? (
        <textarea
          className={`field min-h-36 resize-y ${enc === "hex" ? "font-mono" : ""}`}
          dir={enc === "hex" ? "ltr" : "auto"}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={enc === "hex" ? "31 32 33 34" : t.placeholder}
          aria-label={c.input}
        />
      ) : (
        <>
          <FileDrop c={c} onFiles={(f) => setFile(f[0])} compact={!!file} />
          {file && (
            <p className="text-sm text-text-secondary">
              {file.name} · {formatBytes(file.size)}
              {progress !== null && file.size > 0 && ` · ${c.processing} ${Math.round((100 * progress) / file.size)}%`}
            </p>
          )}
        </>
      )}
      <ErrorText msg={err} />

      <div className="space-y-2">
        {shown.map((a) => {
          const v = show(a, res[a.id]);
          const m = matches(a);
          return (
            <div key={a.id} className={`flex min-w-0 items-center gap-3 rounded-xl border bg-surface-card p-3 shadow-xs ${m ? "border-semantic-success" : "border-border"}`}>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 text-xs text-text-secondary">
                  {a.name}
                  {m && <Badge variant="success">{t.match}</Badge>}
                </div>
                <div className="break-all font-mono text-[15px] text-text-primary" dir="ltr">
                  {progress !== null ? <span className="text-text-muted">...</span> : v || <span className="text-text-muted">-</span>}
                </div>
              </div>
              <CopyButton text={v} c={c} />
            </div>
          );
        })}
      </div>

      <MoreOptions c={c} defaultOpen={false}>
        <div className="w-full">
          <Input label={t.compare} value={expected} onChange={(e) => setExpected(e.target.value)} placeholder="cbf43926" dir="ltr" className="font-mono" />
          {exp && Object.keys(res).length > 0 && (
            <p className={`mt-2 text-sm ${anyMatch ? "text-semantic-success" : "text-semantic-error"}`}>
              {anyMatch ? fmt(t.compareOk, { name: ALGOS.filter(matches).map((a) => a.name).join(", ") }) : t.compareNo}
            </p>
          )}
        </div>
      </MoreOptions>
      <p className="text-xs text-text-tertiary">{t.note}</p>
    </div>
  );
}
