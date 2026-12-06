"use client";
// Navkar (Namokar) Mantra: the Jain prayer in the original Prakrit (Devanagari), a transliteration, a
// line-by-line meaning, and a 108-bead mala counter (shared BeadCounter) for counting recitations.
import { useMemo } from "react";
import { Info } from "@/components/icons";
import { CopyButton, type ToolProps } from "./kit";
import { Note } from "./_pdf-3/ui";
import { BeadCounter, beadTx, type BeadPreset } from "./_faith/BeadCounter";
import { pageLang } from "./_faith/format";
import { devanagariToLatin } from "./_faith/translit";

const LINES = ["णमो अरिहंताणं", "णमो सिद्धाणं", "णमो आयरियाणं", "णमो उवज्झायाणं", "णमो लोए सव्व साहूणं", "एसो पंच णमोक्कारो, सव्व पावप्पणासणो", "मंगलाणं च सव्वेसिं, पढमं हवइ मंगलं"];

export default function NavkarMantra({ t, c }: ToolProps) {
  const lang = pageLang();
  const lines = useMemo(() => LINES.map((l, i) => ({ dev: l, lat: devanagariToLatin(l), gloss: t[`l${i + 1}`] })), [t]);
  const presets: BeadPreset[] = useMemo(
    () => [
      { id: "navkar", label: t.p_navkar, text: LINES.slice(0, 5).join("\n"), translit: lines.slice(0, 5).map((l) => l.lat).join(" · "), gloss: t.g_navkar, target: 108, lang: "pra", dir: "ltr" },
      { id: "first", label: t.p_first, text: LINES[0], translit: lines[0].lat, gloss: t.l1, target: 108, lang: "pra", dir: "ltr" },
      { id: "custom", label: t.p_custom, target: 108 },
    ],
    [t, lines],
  );
  const plain = lines.map((l) => `${l.dev}\n${l.lat}`).join("\n");
  return (
    <div className="grid gap-4 lg:grid-cols-2 lg:items-start">
      <section className="panel space-y-3" aria-label={t.text}>
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-text-primary">{t.text}</h2>
          <CopyButton text={plain} c={c} />
        </div>
        <ol className="space-y-3">
          {lines.map((l, i) => (
            <li key={i} className={i === 5 ? "border-t border-border pt-3" : ""}>
              <p lang="pra" className="text-2xl leading-relaxed text-text-primary">
                {l.dev}
              </p>
              <p className="text-sm italic text-text-secondary">{l.lat}</p>
              <p className="text-sm text-text-tertiary">{l.gloss}</p>
            </li>
          ))}
        </ol>
        <p className="text-xs text-text-tertiary">{t.source}</p>
      </section>
      <div className="space-y-4">
        <BeadCounter storageKey="navkar" presets={presets} tx={beadTx(t)} lang={lang} targets={[9, 27, 54, 108]} />
        <Note icon={<Info size={15} />}>{t.note}</Note>
      </div>
    </div>
  );
}
