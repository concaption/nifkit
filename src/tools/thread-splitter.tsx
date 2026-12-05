"use client";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { cn } from "@/lib/utils";
import { Check, Controls, CopyButton, DownloadButton, Panel, PaneHeader, Segmented, fmt, type ToolProps } from "./kit";
import { measure, splitThread, type Counter } from "./_social/text";

const TARGETS: { id: string; name: string; limit: number; how: Counter }[] = [
  { id: "x", name: "X", limit: 280, how: "x" },
  { id: "threads", name: "Threads", limit: 500, how: "codepoints" },
  { id: "bluesky", name: "Bluesky", limit: 300, how: "graphemes" },
  { id: "mastodon", name: "Mastodon", limit: 500, how: "mastodon" },
  { id: "linkedin", name: "LinkedIn", limit: 1250, how: "codepoints" },
];

type Num = "slash" | "paren" | "bracket" | "open" | "none";

function tag(fmtId: Num, i: number, n: number, pos: "start" | "end") {
  if (fmtId === "none") return "";
  const k = i + 1;
  const core = fmtId === "slash" ? `${k}/${n}` : fmtId === "paren" ? `(${k}/${n})` : fmtId === "bracket" ? `[${k}/${n}]` : `${k}/`;
  return pos === "start" ? core + " " : " " + core;
}

export default function ThreadSplitter({ t, c }: ToolProps) {
  const [text, setText] = useState(t.example ?? "");
  const [target, setTarget] = useState("x");
  const [custom, setCustom] = useState<number | null>(280);
  const [num, setNum] = useState<Num>("slash");
  const [pos, setPos] = useState<"start" | "end">("end");
  const [paras, setParas] = useState(true);

  const tg = TARGETS.find((x) => x.id === target);
  const limit = tg ? tg.limit : Math.max(20, custom ?? 280);
  const how: Counter = tg ? tg.how : "codepoints";

  const posts = useMemo(() => splitThread(text, limit, how, (i, n) => tag(num, i, n, pos), pos, paras), [text, limit, how, num, pos, paras]);
  const all = posts.join("\n\n");

  return (
    <div className="space-y-4">
      <Controls>
        <Select
          label={t.platform}
          value={target}
          onChange={setTarget}
          options={[...TARGETS.map((x) => ({ value: x.id, label: `${x.name} (${x.limit})` })), { value: "custom", label: t.custom }]}
          containerClassName="w-full sm:w-52"
        />
        {target === "custom" && <NumberField label={t.limit} value={custom} onChange={setCustom} min={20} max={100000} className="w-32" />}
        <Select
          label={t.numbering}
          value={num}
          onChange={(v) => setNum(v as Num)}
          options={[
            { value: "slash", label: "1/5" },
            { value: "paren", label: "(1/5)" },
            { value: "bracket", label: "[1/5]" },
            { value: "open", label: "1/" },
            { value: "none", label: t.numNone },
          ]}
          containerClassName="w-full sm:w-36"
        />
        {num !== "none" && (
          <Segmented
            label={t.position}
            value={pos}
            onChange={setPos}
            options={[
              { value: "start", label: t.posStart },
              { value: "end", label: t.posEnd },
            ]}
          />
        )}
        <Check label={t.paragraphs} v={paras} set={setParas} />
      </Controls>

      <Panel>
        <PaneHeader label={t.inputLabel} htmlFor="thread-in">
          <Button size="sm" variant="ghost" disabled={!text} onClick={() => setText("")}>
            {c.clear}
          </Button>
        </PaneHeader>
        <textarea id="thread-in" className="field min-h-56 resize-y" value={text} onChange={(e) => setText(e.target.value)} dir="auto" placeholder={t.placeholder} />
      </Panel>

      {posts.length > 0 && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-medium text-text-primary">{fmt(t.count, { n: posts.length })}</p>
            <div className="flex gap-1.5">
              <DownloadButton data={all} filename="thread.txt" c={c} />
              <CopyButton text={all} c={c} />
            </div>
          </div>
          <ol className="space-y-2">
            {posts.map((p, i) => {
              const n = measure(p, how);
              return (
                <li key={i} className="rounded-2xl border border-border bg-surface-card p-4 shadow-xs">
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-text-tertiary">{fmt(t.postN, { n: i + 1 })}</span>
                    <div className="flex items-center gap-2">
                      <span className={cn("text-xs tabular-nums", n > limit ? "text-semantic-error" : "text-text-tertiary")} dir="ltr">
                        {n}/{limit}
                      </span>
                      <CopyButton text={p} c={c} />
                    </div>
                  </div>
                  <p className="whitespace-pre-wrap break-words text-sm text-text-primary" dir="auto">
                    {p}
                  </p>
                </li>
              );
            })}
          </ol>
        </div>
      )}
    </div>
  );
}
