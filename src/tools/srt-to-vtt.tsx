"use client";
import { useMemo, useState } from "react";
import { Input } from "@/components/ui/Input";
import { Check, Controls, type ToolProps } from "./kit";
import { SAMPLE_SRT, toVtt } from "./_subtitles/core";
import { SubInput, SubOutput, outName, useSubText } from "./_subtitles/ui";

export default function SrtToVtt({ t, c }: ToolProps) {
  const sub = useSubText();
  const [ids, setIds] = useState(false);
  const [header, setHeader] = useState("");
  const out = useMemo(() => {
    const p = sub.parsed;
    if (!p || !p.cues.length) return "";
    // SRT numbers become cue identifiers only when asked; VTT input keeps its own ids, styles and notes.
    const cues = p.cues.map((cue, i) => ({ ...cue, id: p.format === "srt" ? String(i + 1) : cue.id }));
    return toVtt(cues, { ids: p.format === "vtt" || ids, header: header.trim() || p.header, blocks: p.blocks });
  }, [sub.parsed, ids, header]);
  return (
    <div className="space-y-4">
      <Controls>
        <Check label={t.keepNumbers} v={ids} set={setIds} />
        <div className="w-full max-w-xs">
          <Input label={t.header} value={header} onChange={(e) => setHeader(e.target.value)} placeholder="Kind: captions" dir="auto" />
        </div>
      </Controls>
      <div className="grid gap-4 lg:grid-cols-2">
        <SubInput sub={sub} t={t} c={c} label={t.inLabel} sample={SAMPLE_SRT} id="srt-in" />
        <SubOutput value={out} c={c} label={t.outLabel} filename={outName(sub, "", "vtt")} error={sub.parsed && !sub.parsed.cues.length ? t.noCues : null} />
      </div>
    </div>
  );
}
