"use client";
import { useState } from "react";
import { Check, Segmented, fmt, type ToolProps } from "./kit";
import { cssToTailwind } from "./_codegen/twdriver";
import { CodeIO } from "./_codegen/ui";
import { NumberField } from "@/components/ui/NumberField";

const SAMPLE = `.card {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 16px 24px;
  margin: 0 auto;
  max-width: 28rem;
  background-color: #ffffff;
  color: #1e293b;
  border: 1px solid #e2e8f0;
  border-radius: 12px;
  box-shadow: 0 1px 3px 0 rgba(0, 0, 0, 0.1), 0 1px 2px -1px rgba(0, 0, 0, 0.1);
  font-size: 14px;
  font-weight: 600;
  transition-duration: 200ms;
}

.card:hover {
  background-color: #f8fafc;
  transform: translateY(-2px);
}

@media (min-width: 768px) {
  .card {
    padding: 2rem;
  }
}`;

export default function CssToTailwind({ t, c }: ToolProps) {
  const [arbitrary, setArbitrary] = useState(true);
  const [output, setOutput] = useState<"classes" | "apply">("classes");
  const [rem, setRem] = useState<number | null>(16);
  const [nearest, setNearest] = useState(true);
  return (
    <CodeIO
      t={t}
      c={c}
      sample={SAMPLE}
      accept=".css,text/css,text/plain"
      inputLabel="CSS"
      outputLabel="Tailwind"
      outName={(b) => `${b ?? "tailwind"}.${output === "apply" ? "css" : "txt"}`}
      deps={[arbitrary, output, rem, nearest]}
      transform={(s) => {
        const r = cssToTailwind(s, { rem: rem || 16, arbitrary, tolerance: nearest ? 12 : 1, output });
        return { code: r.code, notes: r.unmatched.length ? [fmt(t.unmatched, { n: r.unmatched.length }), ...r.unmatched] : [] };
      }}
      controls={
        <>
          <Segmented label={t.output} showLabel value={output} onChange={setOutput} options={[{ value: "classes", label: t.classList }, { value: "apply", label: "@apply" }]} />
          <div className="w-36">
            <NumberField label={t.rootSize} value={rem} onChange={setRem} min={1} max={64} suffix="px" />
          </div>
          <Check label={t.arbitrary} v={arbitrary} set={setArbitrary} />
          <Check label={t.nearest} v={nearest} set={setNearest} />
        </>
      }
    />
  );
}
