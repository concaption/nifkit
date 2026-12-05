"use client";
import { useEffect, useMemo, useState } from "react";
import { Refresh } from "@/components/icons";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { NumberField } from "@/components/ui/NumberField";
import { Check, CopyButton, ErrorText, Field, Output, Segmented, type ToolProps } from "./kit";
import { eui64, formatMac, isLocal, isMulticast, parseMacBytes, randomMacs, type Sep } from "./_network/mac";

type Kind = "unicast" | "multicast";
type Admin = "local" | "universal";

export default function MacAddressGenerator({ t, c }: ToolProps) {
  const [count, setCount] = useState<number | null>(10);
  const [prefix, setPrefix] = useState("");
  const [sep, setSep] = useState<Sep>("colon");
  const [upper, setUpper] = useState(true);
  const [kind, setKind] = useState<Kind>("unicast");
  const [admin, setAdmin] = useState<Admin>("local");
  const [unique, setUnique] = useState(true);
  const [seed, setSeed] = useState(0);
  const [macs, setMacs] = useState<number[][]>([]);
  const [inspect, setInspect] = useState("");

  const pre = useMemo(() => parseMacBytes(prefix, 5), [prefix]);
  const prefixErr = prefix.trim() && !pre ? t.badPrefix : null;

  useEffect(() => {
    if (!pre) return;
    setMacs(randomMacs(Math.max(1, Math.min(1000, count ?? 1)), { prefix: pre, multicast: kind === "multicast", local: admin === "local", unique }));
  }, [pre, count, kind, admin, unique, seed]);

  const out = macs.map((m) => formatMac(m, sep, upper)).join("\n");
  const preBits = pre && pre.length ? { multicast: isMulticast(pre), local: isLocal(pre) } : null;

  const ib = parseMacBytes(inspect, 6);
  const full = ib && ib.length === 6 ? ib : null;

  return (
    <div className="space-y-4">
      <div className="panel space-y-4">
        <div className="flex flex-wrap items-end gap-4">
          <div className="w-32">
            <NumberField label={t.count} value={count} onChange={setCount} min={1} max={1000} />
          </div>
          <div className="min-w-0 flex-1 basis-48">
            <Input label={t.prefix} value={prefix} onChange={(e) => setPrefix(e.target.value)} placeholder="00:1A:2B" dir="ltr" spellCheck={false} autoCapitalize="off" />
          </div>
          <Button variant="secondary" onClick={() => setSeed((s) => s + 1)} className="gap-1.5" disabled={!pre}>
            <Refresh size={16} aria-hidden="true" />
            {t.regenerate}
          </Button>
        </div>
        <ErrorText msg={prefixErr} />
        {preBits && (
          <p className="text-xs text-text-tertiary">
            {preBits.multicast ? t.prefixMulticast : t.prefixUnicast} {preBits.local ? t.prefixLocal : t.prefixUniversal}
          </p>
        )}
        <div className="flex flex-wrap items-end gap-4">
          <Field label={t.format}>
            <Segmented
              label={t.format}
              value={sep}
              onChange={setSep}
              options={[
                { value: "colon", label: "AA:BB" },
                { value: "hyphen", label: "AA-BB" },
                { value: "dot", label: "AABB.CC" },
                { value: "none", label: "AABBCC" },
              ]}
            />
          </Field>
          <Field label={t.case}>
            <Segmented label={t.case} value={upper ? "u" : "l"} onChange={(v) => setUpper(v === "u")} options={[{ value: "u", label: t.upper }, { value: "l", label: t.lower }]} />
          </Field>
          {!pre?.length && (
            <>
              <Field label={t.cast}>
                <Segmented label={t.cast} value={kind} onChange={setKind} options={[{ value: "unicast", label: t.unicast }, { value: "multicast", label: t.multicast }]} />
              </Field>
              <Field label={t.admin}>
                <Segmented label={t.admin} value={admin} onChange={setAdmin} options={[{ value: "local", label: t.local }, { value: "universal", label: t.universal }]} />
              </Field>
            </>
          )}
          <Check label={t.unique} v={unique} set={setUnique} />
        </div>
        <p className="text-xs text-text-tertiary">{pre?.length ? t.prefixNote : admin === "local" ? t.localNote : t.universalNote}</p>
      </div>
      <Output value={out} c={c} label={t.output} filename="mac-addresses.txt" rows={Math.min(14, Math.max(4, macs.length))} />
      <section className="panel space-y-3" aria-label={t.inspectTitle}>
        <h3 className="text-sm font-semibold text-text-primary">{t.inspectTitle}</h3>
        <Input label={t.inspectLabel} value={inspect} onChange={(e) => setInspect(e.target.value)} placeholder="00-1A-2B-3C-4D-5E" dir="ltr" spellCheck={false} autoCapitalize="off" />
        {inspect.trim() && !full && <ErrorText msg={t.badMac} />}
        {full && (
          <div className="space-y-3" aria-live="polite">
            <div className="flex flex-wrap gap-2">
              <Badge variant={isMulticast(full) ? "warning" : "success"}>{isMulticast(full) ? t.multicast : t.unicast}</Badge>
              <Badge variant={isLocal(full) ? "info" : "brand"}>{isLocal(full) ? t.local : t.universal}</Badge>
              {full.every((x) => x === 255) && <Badge variant="warning">{t.broadcast}</Badge>}
              {isLocal(full) && <Badge>{t.maybeRandom}</Badge>}
            </div>
            <dl className="grid gap-x-4 gap-y-1.5 text-sm sm:grid-cols-[max-content_1fr]">
              {(
                [
                  [t.fColon, formatMac(full, "colon", true)],
                  [t.fHyphen, formatMac(full, "hyphen", true)],
                  [t.fDot, formatMac(full, "dot", false)],
                  [t.fBare, formatMac(full, "none", false)],
                  [t.oui, formatMac(full.slice(0, 3), "colon", true)],
                  [t.eui64, eui64(full).iid],
                  [t.linkLocal, eui64(full).linkLocal],
                  [t.decimal, BigInt("0x" + formatMac(full, "none", false)).toString()],
                ] as [string, string][]
              ).map(([k, v]) => (
                <div key={k} className="contents">
                  <dt className="text-text-tertiary">{k}</dt>
                  <dd className="flex min-w-0 items-center gap-2">
                    <code dir="ltr" className="min-w-0 break-all font-mono text-text-primary">{v}</code>
                    <CopyButton text={v} c={c} variant="ghost" />
                  </dd>
                </div>
              ))}
            </dl>
            <p className="text-xs text-text-tertiary">{t.ouiNote}</p>
          </div>
        )}
      </section>
    </div>
  );
}
