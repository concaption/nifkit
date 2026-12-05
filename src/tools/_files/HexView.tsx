"use client";
import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight } from "@/components/icons";
import { IconButton } from "@/components/ui/IconButton";
import { hexLines } from "./ui";

/** Paged hex dump of a Blob. Reads only the visible page. */
export function HexView({ file, labels, rows = 32 }: { file: Blob; labels: { prev: string; next: string; goto: string; range: string }; rows?: number }) {
  const page = rows * 16;
  const [off, setOff] = useState(0);
  const [bytes, setBytes] = useState<Uint8Array>(new Uint8Array(0));
  const [jump, setJump] = useState("");
  useEffect(() => setOff(0), [file]);
  useEffect(() => {
    let live = true;
    file
      .slice(off, off + page)
      .arrayBuffer()
      .then((b) => live && setBytes(new Uint8Array(b)));
    return () => {
      live = false;
    };
  }, [file, off, page]);
  const go = (v: string) => {
    const s = v.trim().toLowerCase();
    const n = s.startsWith("0x") ? parseInt(s.slice(2), 16) : /[a-f]/.test(s) ? parseInt(s, 16) : parseInt(s, 10);
    if (Number.isFinite(n) && n >= 0) setOff(Math.min(Math.floor(n / 16) * 16, Math.max(0, Math.floor((file.size - 1) / 16) * 16)));
  };
  const lines = hexLines(bytes, off);
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <IconButton label={labels.prev} variant="secondary" size="sm" disabled={off === 0} onClick={() => setOff(Math.max(0, off - page))}>
          <ChevronLeft className="rtl:rotate-180" aria-hidden="true" />
        </IconButton>
        <IconButton label={labels.next} variant="secondary" size="sm" disabled={off + page >= file.size} onClick={() => setOff(off + page)}>
          <ChevronRight className="rtl:rotate-180" aria-hidden="true" />
        </IconButton>
        <span className="text-xs text-text-secondary tabular-nums" dir="ltr">
          {labels.range.replace("{a}", off.toLocaleString()).replace("{b}", Math.min(file.size, off + page).toLocaleString()).replace("{n}", file.size.toLocaleString())}
        </span>
        <input
          className="field ms-auto h-8 w-36 font-mono text-xs"
          placeholder="0x0000"
          aria-label={labels.goto}
          value={jump}
          dir="ltr"
          onChange={(e) => setJump(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && go(jump)}
          onBlur={() => jump && go(jump)}
        />
      </div>
      <div className="overflow-auto rounded-xl border border-border bg-surface-section p-3" dir="ltr">
        <pre className="font-mono text-[12px] leading-5 text-text-primary">
          {lines.map((l) => (
            <div key={l.off} className="whitespace-pre">
              <span className="text-text-tertiary">{l.off}</span>
              {"  "}
              {l.hex.join(" ").padEnd(47, " ")}
              {"  "}
              <span className="text-text-secondary">{l.ascii}</span>
            </div>
          ))}
        </pre>
      </div>
    </div>
  );
}
