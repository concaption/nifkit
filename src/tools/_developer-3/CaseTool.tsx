"use client";
import { useState } from "react";
import { Select } from "@/components/ui/Select";
import { Check, type ToolProps } from "../kit";
import { Transform } from "./Transform";
import { DEFAULT_OPTS, IDENT_MODES, convertCase, type CaseMode, type CaseOpts } from "./case";

const SAMPLES: Record<string, string> = {
  ident: "user profile id\nXMLHttpRequest handler\nget-HTTP-response code\nCafé menu v2",
  text: "the quick brown fox jumps over the lazy dog. it was a sunny day in NASA's new office.\nwhat a story: a tale of two cities",
};

/** One focused case converter page. Strings used from t: placeholder, perLine, perLineHint, wholeHint, ascii, keepAcronyms, keepCaps, style, smart, allWords, locale, localeDefault, localeTurkish, openFile, example. */
export default function CaseTool({ t, c, mode, ext = "txt" }: ToolProps & { mode: CaseMode; ext?: string }) {
  const [o, setO] = useState<CaseOpts>(DEFAULT_OPTS);
  const set = <K extends keyof CaseOpts>(k: K, v: CaseOpts[K]) => setO((p) => ({ ...p, [k]: v }));
  const isIdent = IDENT_MODES.includes(mode);

  const controls = (
    <>
      {isIdent && <Check label={t.perLine} v={o.perLine} set={(v) => set("perLine", v)} />}
      {isIdent && <Check label={t.ascii} v={o.ascii} set={(v) => set("ascii", v)} />}
      {(mode === "camel" || mode === "pascal") && <Check label={t.keepAcronyms} v={o.keepAcronyms} set={(v) => set("keepAcronyms", v)} />}
      {(mode === "title" || mode === "sentence") && <Check label={t.keepCaps} v={o.keepCaps} set={(v) => set("keepCaps", v)} />}
      {mode === "title" && (
        <Select
          label={t.style}
          value={o.titleStyle}
          onChange={(v) => set("titleStyle", v as CaseOpts["titleStyle"])}
          containerClassName="w-full sm:w-96"
          options={[
            { value: "smart", label: t.smart },
            { value: "all", label: t.allWords },
          ]}
        />
      )}
      {(mode === "lower" || mode === "upper") && (
        <Select
          label={t.locale}
          value={o.locale || "default"}
          onChange={(v) => set("locale", v === "default" ? "" : v)}
          containerClassName="w-full sm:w-64"
          options={[
            { value: "default", label: t.localeDefault },
            { value: "tr", label: t.localeTurkish },
          ]}
        />
      )}
    </>
  );

  return (
    <div className="space-y-4">
      <Transform
        c={c}
        t={t}
        example={isIdent ? SAMPLES.ident : SAMPLES.text}
        initial={isIdent ? SAMPLES.ident : SAMPLES.text}
        placeholder={t.placeholder}
        controls={controls}
        outName={`${mode}-case.${ext}`}
        transform={(s) => convertCase(s, mode, o)}
        mono={isIdent}
      />
      {isIdent && <p className="text-xs text-text-tertiary">{o.perLine ? t.perLineHint : t.wholeHint}</p>}
    </div>
  );
}
