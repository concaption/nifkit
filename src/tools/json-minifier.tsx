"use client";
import { useState } from "react";
import { Wand2 } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Check, Stat, Stats, formatBytes, type ToolProps } from "./kit";
import { byteSize, parseJsonOr, repairJson } from "./_data/json";
import { TextIO } from "./_data/ui";

export default function JsonMinifier({ t, c }: ToolProps) {
  const [strip, setStrip] = useState(false);
  return (
    <TextIO
      t={t}
      c={c}
      accept=".json,application/json,text/plain"
      outName={(b) => `${b ?? "data"}.min.json`}
      outDir="ltr"
      initial={'{\n  "name": "Nifkit",\n  "version": 2,\n  "features": [\n    "fast",\n    "private"\n  ],\n  "meta": {\n    "license": null\n  }\n}'}
      controls={<Check label={t.dropNulls} v={strip} set={setStrip} />}
      errorAction={(input, set) => {
        const fixed = repairJson(input);
        return fixed ? (
          <Button type="button" size="sm" variant="primary" className="mt-2 gap-1.5" onClick={() => set(fixed)}>
            <Wand2 size={15} aria-hidden="true" />
            {t.autoFix}
          </Button>
        ) : null;
      }}
      transform={(s) => {
        const v = parseJsonOr(s, t.invalidAt);
        return JSON.stringify(v, strip ? (_k, x) => (x === null ? undefined : x) : undefined) ?? "";
      }}
      footer={(input, output) => {
        if (!output) return null;
        const a = byteSize(input);
        const b = byteSize(output);
        return (
          <Stats>
            <Stat label={t.original} value={formatBytes(a)} />
            <Stat label={t.minified} value={formatBytes(b)} />
            <Stat label={t.saved} value={formatBytes(Math.max(0, a - b))} />
            <Stat label={t.reduction} value={`${a ? (((a - b) / a) * 100).toFixed(1) : 0}%`} />
          </Stats>
        );
      }}
    />
  );
}
