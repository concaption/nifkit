"use client";
import { useMemo, useState } from "react";
import { TextInput } from "./_developer-3/TextInput";
import { Controls, ErrorText, Field, Output, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { cidrStr, mergeCidrs, network, parseCidr4, parseV4, rangeToCidrs, v4, type Cidr4 } from "./_developer-3/ip";

type Mode = "range" | "cidr" | "merge";

const SAMPLE: Record<Mode, string> = {
  range: "192.168.1.10 - 192.168.1.200\n10.0.0.0 - 10.0.3.255",
  cidr: "192.168.1.0/26\n10.0.0.0/22",
  merge: "10.0.0.0/25\n10.0.0.128/25\n10.0.1.0/24\n192.168.0.0/24\n192.168.0.64/26",
};

export default function IpRangeToCidr({ t, c }: ToolProps) {
  const [mode, setMode] = useState<Mode>("range");
  const [text, setText] = useState(SAMPLE.range);

  const res = useMemo(() => {
    const errors: number[] = [];
    const lines = text.split("\n").map((l) => l.trim());
    let out: string[] = [];
    let blocks = 0;
    let addrs = 0;
    if (mode === "range") {
      lines.forEach((l, i) => {
        if (!l) return;
        const m = l.match(/^([\d.]+)\s*(?:-|\u2013|to|\s|,)\s*([\d.]+)$/i);
        const a = m && parseV4(m[1]);
        const b = m && parseV4(m[2]);
        if (a == null || b == null) return errors.push(i + 1);
        const [s, e] = a <= b ? [a, b] : [b, a];
        const list = rangeToCidrs(s, e);
        blocks += list.length;
        addrs += e - s + 1;
        out.push(...list.map(cidrStr));
      });
    } else {
      const list: Cidr4[] = [];
      lines.forEach((l, i) => {
        if (!l) return;
        const p = parseCidr4(l);
        if (!p) return errors.push(i + 1);
        list.push(p);
      });
      if (mode === "cidr") {
        out = list.map((p) => {
          const n = network(p);
          addrs += n.total;
          return `${v4(n.net)} - ${v4(n.bc)}`;
        });
        blocks = list.length;
      } else {
        const merged = mergeCidrs(list);
        merged.forEach((p) => (addrs += network(p).total));
        blocks = merged.length;
        out = merged.map(cidrStr);
      }
    }
    return { out: out.join("\n"), errors, blocks, addrs, inputs: lines.filter(Boolean).length };
  }, [mode, text]);

  return (
    <div className="space-y-4">
      <Controls>
        <Field label={t.mode}>
          <Segmented
            value={mode}
            label={t.mode}
            onChange={(m) => {
              if (text === SAMPLE[mode] || !text.trim()) setText(SAMPLE[m]);
              setMode(m);
            }}
            options={[
              { value: "range", label: t.rangeToCidr },
              { value: "cidr", label: t.cidrToRange },
              { value: "merge", label: t.merge },
            ]}
          />
        </Field>
      </Controls>
      <p className="text-sm text-text-secondary">{t[`help_${mode}`]}</p>
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="min-w-0">
          <TextInput id="ipr-in" value={text} set={setText} c={c} mono openLabel={t.openFile} accept=".txt,.csv,.conf,.list,text/*" example={SAMPLE[mode]} exampleLabel={t.example} className="min-h-72" />
          <ErrorText msg={res.errors.length ? fmt(t.badLines, { lines: res.errors.slice(0, 10).join(", ") }) : null} />
        </div>
        <Output value={res.out} c={c} rows={14} filename={mode === "cidr" ? "ranges.txt" : "cidrs.txt"} />
      </div>
      <Stats>
        <Stat label={t.inputs} value={res.inputs} />
        <Stat label={mode === "cidr" ? t.ranges : t.blocks} value={res.blocks} />
        <Stat label={t.addresses} value={res.addrs.toLocaleString("en-US")} />
      </Stats>
    </div>
  );
}
