"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Shuffle } from "@/components/icons";
import { Check, Controls, ErrorText, Output, Segmented, fmt, type ToolProps } from "./kit";
import { randInt } from "./_random/rng";
import { clampInt } from "./_random-2/util";
import { expandV6, formatV6, parseCidr4, parseCidr6, randomV4, randomV6, type Scope } from "./_random-2/ip";

type Ver = "v4" | "v6" | "both";
type Sep = "newline" | "comma" | "json";

export default function RandomIpGenerator({ t, c }: ToolProps) {
  const [ver, setVer] = useState<Ver>("v4");
  const [scope, setScope] = useState<Scope>("public");
  const [cidr, setCidr] = useState("192.168.1.0/24");
  const [count, setCount] = useState<number | null>(10);
  const [unique, setUnique] = useState(true);
  const [port, setPort] = useState(false);
  const [full, setFull] = useState(false);
  const [sep, setSep] = useState<Sep>("newline");
  const [list, setList] = useState<string[]>([]);
  const [err, setErr] = useState("");

  const c4 = useMemo(() => parseCidr4(cidr), [cidr]);
  const c6 = useMemo(() => parseCidr6(cidr), [cidr]);

  const run = useCallback(() => {
    setErr("");
    const n = clampInt(count, 1, 1000, 10);
    const wantV4 = ver !== "v6";
    const wantV6 = ver !== "v4";
    if (scope === "cidr") {
      if (ver === "both") return setErr(t.cidrOneVersion);
      if ((wantV4 && !c4) || (wantV6 && !c6)) return setErr(ver === "v4" ? t.badCidr4 : t.badCidr6);
    }
    // A small CIDR can hold fewer unique addresses than asked for.
    const capacity = scope === "cidr" ? (ver === "v4" ? 2 ** (32 - c4!.bits) : c6!.bits >= 108 ? 2 ** (128 - c6!.bits) : Infinity) : Infinity;
    const target = unique ? Math.min(n, capacity) : n;
    const seen = new Set<string>();
    const out: string[] = [];
    let guard = 0;
    while (out.length < target && guard++ < target * 50) {
      const v6 = wantV6 && (!wantV4 || randInt(2) === 1);
      let ip = v6 ? (full ? expandV6 : formatV6)(randomV6(scope, randInt, c6)) : randomV4(scope, randInt, c4, true);
      if (unique && seen.has(ip)) continue;
      seen.add(ip);
      if (port) ip = v6 ? `[${ip}]:${1024 + randInt(64512)}` : `${ip}:${1024 + randInt(64512)}`;
      out.push(ip);
    }
    if (out.length < n) setErr(fmt(t.onlyN, { n: out.length }));
    setList(out);
  }, [ver, scope, c4, c6, count, unique, port, full, t]);

  useEffect(() => {
    run();
  }, [run]);

  const text = sep === "json" ? JSON.stringify(list, null, 2) : list.join(sep === "comma" ? ", " : "\n");
  return (
    <div className="space-y-4">
      <Controls>
        <Segmented
          showLabel
          label={t.version}
          value={ver}
          onChange={setVer}
          options={[
            { value: "v4", label: "IPv4" },
            { value: "v6", label: "IPv6" },
            { value: "both", label: t.both },
          ]}
        />
        <Select
          label={t.range}
          value={scope}
          onChange={(v) => {
            setScope(v as Scope);
            if (v === "cidr") setCidr(ver === "v6" ? "2001:db8:abcd::/48" : "192.168.1.0/24");
          }}
          containerClassName="w-64"
          options={[
            { value: "public", label: t.public },
            { value: "private", label: t.private },
            { value: "doc", label: t.doc },
            { value: "any", label: t.any },
            { value: "cidr", label: t.cidr },
          ]}
        />
        {scope === "cidr" && (
          <div className="w-56">
            <Input label={t.cidrLabel} value={cidr} onChange={(e) => setCidr(e.target.value)} dir="ltr" spellCheck={false} placeholder={ver === "v6" ? "2001:db8::/48" : "10.0.0.0/16"} />
          </div>
        )}
        <div className="w-36">
          <NumberField label={t.count} value={count} onChange={setCount} min={1} max={1000} />
        </div>
        <Check label={t.unique} v={unique} set={setUnique} />
        <Check label={t.withPort} v={port} set={setPort} />
        {ver !== "v4" && <Check label={t.fullForm} v={full} set={setFull} />}
        <Button variant="primary" className="gap-1.5" onClick={run}>
          <Shuffle size={15} aria-hidden="true" />
          {c.generate}
        </Button>
      </Controls>
      <p className="text-xs text-text-tertiary">{t[`hint_${scope}`]}</p>
      <ErrorText msg={err} />
      <Segmented
        label={t.format}
        value={sep}
        onChange={setSep}
        options={[
          { value: "newline", label: t.oneLine },
          { value: "comma", label: t.comma },
          { value: "json", label: "JSON" },
        ]}
      />
      <Output value={text} c={c} label={fmt(t.results, { n: list.length })} filename={sep === "json" ? "ip-addresses.json" : "ip-addresses.txt"} rows={12} />
    </div>
  );
}
