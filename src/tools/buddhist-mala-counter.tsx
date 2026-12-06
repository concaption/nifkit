"use client";
// Buddhist mala counter: a 108-bead counter (or 21, 27, 54, 1,080) for the nembutsu, Om Mani Padme Hum, the
// daimoku, Buddho and other recitations, shown in their own script with a reading and a meaning, plus a
// prostration count. Rounds, vibration, a chime per round, a screen wake lock and a session history
// (shared BeadCounter). Everything stays on the device.
import { useMemo } from "react";
import { type ToolProps } from "./kit";
import { BeadCounter, beadTx, type BeadPreset } from "./_faith/BeadCounter";
import { pageLang } from "./_faith/format";

/** Recitations: original script, a reading and the language of the script. */
const RECITATIONS: { id: string; text: string; translit: string; lang: string; target: number }[] = [
  { id: "amituofo", text: "南無阿彌陀佛", translit: "Nāmó Ēmítuófó", lang: "zh-Hant", target: 108 },
  { id: "nembutsu", text: "南無阿弥陀仏", translit: "Namu Amida Butsu", lang: "ja", target: 108 },
  { id: "namMo", text: "Nam mô A Di Đà Phật", translit: "Nam mô A Di Đà Phật", lang: "vi", target: 108 },
  { id: "maniPadme", text: "ཨོཾ་མ་ཎི་པདྨེ་ཧཱུྃ", translit: "Oṃ maṇi padme hūṃ", lang: "bo", target: 108 },
  { id: "tara", text: "ཨོཾ་ཏཱ་རེ་ཏུཏྟཱ་རེ་ཏུ་རེ་སྭཱ་ཧཱ", translit: "Oṃ tāre tuttāre ture svāhā", lang: "bo", target: 108 },
  { id: "daimoku", text: "南無妙法蓮華経", translit: "Nam(u) myōhō renge kyō", lang: "ja", target: 108 },
  { id: "buddho", text: "พุทโธ", translit: "Buddho", lang: "th", target: 108 },
  { id: "namoTassa", text: "Namo tassa bhagavato arahato sammāsambuddhassa", translit: "", lang: "pi", target: 108 },
];

export default function BuddhistMalaCounter({ t }: ToolProps) {
  const lang = pageLang();
  const presets: BeadPreset[] = useMemo(
    () => [
      ...RECITATIONS.map((r) => ({ id: r.id, label: t[`p_${r.id}`], text: r.text, translit: r.translit || undefined, gloss: t[`g_${r.id}`], target: r.target, lang: r.lang, dir: "ltr" as const })),
      { id: "prostrations", label: t.p_prostrations, gloss: t.g_prostrations, target: 108 },
      { id: "custom", label: t.p_custom, target: 108 },
    ],
    [t],
  );
  return (
    <div className="mx-auto max-w-xl space-y-4 [&_[lang=bo]]:leading-loose [&_[lang=bo]]:[font-family:'Noto_Serif_Tibetan','Microsoft_Himalaya','Jomolhari',serif]">
      <BeadCounter storageKey="buddhist-mala" presets={presets} tx={beadTx(t)} lang={lang} targets={[21, 27, 54, 108, 1080]} />
      <p className="text-xs text-text-tertiary">{t.malaNote}</p>
    </div>
  );
}
