"use client";
// Gurmukhi transliterator: Gurmukhi to Latin (with or without the final inherent "a"), Gurmukhi to
// Shahmukhi (Perso-Arabic Punjabi, approximate) and a phonetic Latin-to-Gurmukhi keyboard with a key chart.
// Rule-based and offline; good for reading and search, not a scholarly edition.
import { useState } from "react";
import { Info } from "@/components/icons";
import { Textarea } from "@/components/ui/Textarea";
import { Check, CopyButton, DownloadButton, PaneHeader, Segmented, type ToolProps } from "./kit";
import { Note } from "./_pdf-3/ui";
import { gurmukhiToLatin, gurmukhiToShahmukhi } from "./_faith/translit";
import { CONS, SIGNS, VOWELS, latinToGurmukhi } from "./_sikh/phonetic";
import { GURMUKHI_FONT, SHAHMUKHI_FONT, useGurmukhiFont } from "./_sikh/font";

type Mode = "latin" | "shahmukhi" | "type";
const SAMPLE_G = "ੴ ਸਤਿ ਨਾਮੁ ਕਰਤਾ ਪੁਰਖੁ ਨਿਰਭਉ ਨਿਰਵੈਰੁ\nਅਕਾਲ ਮੂਰਤਿ ਅਜੂਨੀ ਸੈਭੰ ਗੁਰ ਪ੍ਰਸਾਦਿ ॥";
const SAMPLE_L = "vaahiguru ji kaa khaalsaa, vaahiguru ji kii fatih";

export default function GurmukhiTransliterator({ t, c }: ToolProps) {
  useGurmukhiFont();
  const [mode, setMode] = useState<Mode>("latin");
  const [input, setInput] = useState(SAMPLE_G);
  const [finalA, setFinalA] = useState(false);
  const [digits, setDigits] = useState(true);
  const output = mode === "latin" ? input.split("\n").map((l) => gurmukhiToLatin(l, finalA)).join("\n") : mode === "shahmukhi" ? gurmukhiToShahmukhi(input) : latinToGurmukhi(input, digits);
  const switchMode = (m: Mode) => {
    // Swap the sample when the input is still a sample, so each mode starts with something sensible.
    if (m === "type" && (input === SAMPLE_G || !input)) setInput(SAMPLE_L);
    if (m !== "type" && (input === SAMPLE_L || !input)) setInput(SAMPLE_G);
    setMode(m);
  };
  const outFont = mode === "shahmukhi" ? SHAHMUKHI_FONT : mode === "type" ? GURMUKHI_FONT : undefined;

  return (
    <div className="space-y-4">
      <section className="panel flex flex-wrap items-end gap-4" aria-label={t.options}>
        <Segmented
          label={t.mode}
          showLabel
          value={mode}
          onChange={switchMode}
          options={[
            { value: "latin", label: t.toLatin },
            { value: "shahmukhi", label: t.toShahmukhi },
            { value: "type", label: t.typeGurmukhi },
          ]}
        />
        <div className="pb-2">
          {mode === "latin" && <Check label={t.finalA} v={finalA} set={setFinalA} />}
          {mode === "type" && <Check label={t.digits} v={digits} set={setDigits} />}
        </div>
      </section>
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="panel min-w-0">
          <Textarea
            label={mode === "type" ? t.inputLatin : t.inputGurmukhi}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            rows={8}
            spellCheck={false}
            lang={mode === "type" ? "en" : "pa"}
            style={mode === "type" ? undefined : { fontFamily: GURMUKHI_FONT, fontSize: "1.125rem" }}
          />
        </section>
        <section className="panel min-w-0">
          <PaneHeader label={t.output}>
            <DownloadButton data={output} filename="transliteration.txt" c={c} />
            <CopyButton text={output} c={c} />
          </PaneHeader>
          <p
            lang={mode === "shahmukhi" ? "pnb" : mode === "type" ? "pa" : "pa-Latn"}
            dir={mode === "shahmukhi" ? "rtl" : "ltr"}
            aria-live="polite"
            className="min-h-48 whitespace-pre-wrap rounded-lg bg-surface-section p-3 text-lg leading-loose text-text-primary"
            style={outFont ? { fontFamily: outFont } : undefined}
          >
            {output}
          </p>
        </section>
      </div>
      {mode === "type" && (
        <section className="panel space-y-3" aria-label={t.keyChart}>
          <h2 className="text-sm font-semibold text-text-primary">{t.keyChart}</h2>
          {[
            { title: t.consonants, rows: CONS.map(([k, v]) => [k, v]) },
            { title: t.vowels, rows: VOWELS.map(([k, v, m]) => [k, m ? `${v} ◌${m}` : v]) },
            { title: t.signs, rows: SIGNS.map(([k, v]) => [k, v === "੍" || v === "ੰ" || v === "ਂ" || v === "ੱ" ? `◌${v}` : v]) },
          ].map((g) => (
            <div key={g.title}>
              <h3 className="mb-1 text-xs text-text-tertiary">{g.title}</h3>
              <ul className="flex flex-wrap gap-1.5">
                {g.rows.map(([k, v]) => (
                  <li key={k} className="flex items-baseline gap-1.5 rounded-md border border-border px-2 py-1 text-sm">
                    <kbd className="font-mono text-xs text-text-secondary">{k}</kbd>
                    <span lang="pa" style={{ fontFamily: GURMUKHI_FONT }} className="text-text-primary">
                      {v}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </section>
      )}
      <Note icon={<Info size={15} />}>{t.note}</Note>
    </div>
  );
}
