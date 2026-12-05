"use client";
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { DateTimePicker } from "@/components/ui/DatePicker";
import { Input } from "@/components/ui/Input";
import { NumberField } from "@/components/ui/NumberField";
import { RefreshCw } from "@/components/icons";
import { Check, Controls, ErrorText, Field, Output, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { decodeUlid, fromUuid, generate, bytesToUlid, toUuid } from "./_hashes-crypto/ulid";
import { toHex } from "./_hashes-crypto/hashers";

const pad = (n: number) => String(n).padStart(2, "0");
function localNow() {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

export default function UlidGenerator({ t, c }: ToolProps) {
  const [count, setCount] = useState<number | null>(10);
  const [when, setWhen] = useState<"now" | "custom">("now");
  const [custom, setCustom] = useState("");
  const [monotonic, setMonotonic] = useState(true);
  const [lower, setLower] = useState(false);
  const [as, setAs] = useState<"ulid" | "uuid">("ulid");
  const [list, setList] = useState<string[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [seed, setSeed] = useState(0);
  const [probe, setProbe] = useState("");

  useEffect(() => setCustom((v) => v || localNow()), []);

  useEffect(() => {
    setErr(null);
    const n = Math.max(1, Math.min(1000, count ?? 1));
    const ms = when === "now" ? Date.now() : new Date(custom).getTime();
    if (!Number.isFinite(ms) || ms < 0) return setErr(t.badTime);
    try {
      const out = generate(n, ms, monotonic);
      setList(out);
      setProbe((p) => p || out[0]);
    } catch {
      setErr(t.overflow);
    }
  }, [count, when, custom, monotonic, seed, t]);

  const shown = list.map((u) => {
    if (as === "uuid") {
      const d = decodeUlid(u);
      return "bytes" in d ? toUuid(d.bytes) : u;
    }
    return lower ? u.toLowerCase() : u;
  });

  const decoded = useMemo(() => {
    const s = probe.trim();
    if (!s) return null;
    const asUuid = fromUuid(s);
    if (asUuid && s.length !== 26) {
      const d = decodeUlid(bytesToUlid(asUuid));
      return "bytes" in d ? { ...d, from: "uuid" as const } : { error: d.error };
    }
    const d = decodeUlid(s);
    return "bytes" in d ? { ...d, from: "ulid" as const } : { error: d.error };
  }, [probe]);

  return (
    <div className="space-y-4">
      <Controls>
        <NumberField label={t.count} value={count} onChange={setCount} min={1} max={1000} step={1} className="w-32" />
        <Field label={t.time}>
          <Segmented value={when} onChange={setWhen} options={[{ value: "now", label: t.now }, { value: "custom", label: t.custom }]} label={t.time} />
        </Field>
        {when === "custom" && <DateTimePicker label={t.timestamp} value={custom} onChange={setCustom} seconds />}
        <Field label={t.outputAs}>
          <Segmented value={as} onChange={setAs} options={[{ value: "ulid", label: "ULID" }, { value: "uuid", label: "UUID" }]} label={t.outputAs} />
        </Field>
        <Check label={t.monotonic} v={monotonic} set={setMonotonic} />
        {as === "ulid" && <Check label={t.lowercase} v={lower} set={setLower} />}
        <Button variant="secondary" onClick={() => setSeed((s) => s + 1)} className="gap-1.5">
          <RefreshCw size={16} aria-hidden="true" />
          {t.regenerate}
        </Button>
      </Controls>
      <ErrorText msg={err} />
      <Output value={shown.join("\n")} c={c} label={fmt(t.generated, { n: shown.length })} filename="ulids.txt" rows={Math.min(12, Math.max(3, shown.length))} />
      <p className="text-xs text-text-tertiary">{monotonic ? t.monotonicHint : t.randomHint}</p>

      <div className="panel space-y-3">
        <h2 className="text-sm font-semibold text-text-primary">{t.decodeTitle}</h2>
        <Input label={t.decodeInput} value={probe} onChange={(e) => setProbe(e.target.value)} dir="ltr" className="font-mono" spellCheck={false} placeholder="01ARYZ6S41TSV4RRFFQ69G5FAV" />
        {decoded && "error" in decoded && <ErrorText msg={t["err_" + decoded.error]} />}
        {decoded && "bytes" in decoded && (
          <Stats>
            <Stat label={t.utc} value={<span dir="ltr">{new Date(decoded.time).toISOString()}</span>} />
            <Stat label={t.local} value={<span dir="ltr">{new Date(decoded.time).toLocaleString()}</span>} />
            <Stat label={t.unixMs} value={<span dir="ltr">{decoded.time}</span>} />
            <Stat label="ULID" value={<span className="break-all font-mono text-xs" dir="ltr">{decoded.canonical}</span>} />
            <Stat label="UUID" value={<span className="break-all font-mono text-xs" dir="ltr">{toUuid(decoded.bytes)}</span>} />
            <Stat label={t.randomness} value={<span className="break-all font-mono text-xs" dir="ltr">{toHex(decoded.random)}</span>} hint={t.randomBits} />
          </Stats>
        )}
      </div>
      <p className="text-xs text-text-tertiary">{t.note}</p>
    </div>
  );
}
