"use client";
// Japa mala counter: a 108-bead mala on screen for mantra repetition, with common Hindu, Buddhist, Jain and Sikh
// mantras in their own script plus a reading and a short meaning, rounds of 108 (or 27, 54, 1008, custom),
// vibration, a chime per round, a screen wake lock and a session history (shared BeadCounter).
import { useMemo, type CSSProperties } from "react";
import { type ToolProps } from "./kit";
import { BeadCounter, beadTx, type BeadPreset } from "./_faith/BeadCounter";
import { pageLang } from "./_faith/format";
import { FONT_STACK } from "./_hindu/regions";

const MANTRAS: { id: string; text: string; translit: string; lang: string; target: number }[] = [
  { id: "omNamahShivaya", text: "ॐ नमः शिवाय", translit: "oṃ namaḥ śivāya", lang: "sa", target: 108 },
  { id: "hareKrishna", text: "हरे कृष्ण हरे कृष्ण कृष्ण कृष्ण हरे हरे\nहरे राम हरे राम राम राम हरे हरे", translit: "hare kṛṣṇa hare kṛṣṇa kṛṣṇa kṛṣṇa hare hare\nhare rāma hare rāma rāma rāma hare hare", lang: "sa", target: 108 },
  { id: "gayatri", text: "ॐ भूर्भुवः स्वः\nतत्सवितुर्वरेण्यं भर्गो देवस्य धीमहि\nधियो यो नः प्रचोदयात्", translit: "oṃ bhūr bhuvaḥ svaḥ\ntat savitur vareṇyaṃ bhargo devasya dhīmahi\ndhiyo yo naḥ pracodayāt", lang: "sa", target: 108 },
  { id: "omNamoNarayanaya", text: "ॐ नमो नारायणाय", translit: "oṃ namo nārāyaṇāya", lang: "sa", target: 108 },
  { id: "shriRam", text: "श्री राम जय राम जय जय राम", translit: "śrī rām jay rām jay jay rām", lang: "hi", target: 108 },
  { id: "omGanesha", text: "ॐ गं गणपतये नमः", translit: "oṃ gaṃ gaṇapataye namaḥ", lang: "sa", target: 108 },
  { id: "mahamrityunjaya", text: "ॐ त्र्यम्बकं यजामहे सुगन्धिं पुष्टिवर्धनम्\nउर्वारुकमिव बन्धनान्मृत्योर्मुक्षीय मामृतात्", translit: "oṃ tryambakaṃ yajāmahe sugandhiṃ puṣṭivardhanam\nurvārukam iva bandhanān mṛtyor mukṣīya māmṛtāt", lang: "sa", target: 108 },
  { id: "omManiPadmeHum", text: "ཨོཾ་མ་ཎི་པདྨེ་ཧཱུྃ", translit: "oṃ maṇi padme hūṃ", lang: "bo", target: 108 },
  { id: "navkar", text: "णमो अरिहंताणं", translit: "ṇamo arihaṃtāṇaṃ", lang: "pra", target: 108 },
  { id: "waheguru", text: "ਵਾਹਿਗੁਰੂ", translit: "vāhigurū", lang: "pa", target: 108 },
  { id: "om", text: "ॐ", translit: "oṃ", lang: "sa", target: 108 },
];

export default function JapaMalaCounter({ t }: ToolProps) {
  const lang = pageLang();
  const presets: BeadPreset[] = useMemo(
    () => [...MANTRAS.map((m) => ({ id: m.id, label: t[`p_${m.id}`], text: m.text, translit: m.translit.replace(/\n/g, " / "), gloss: t[`g_${m.id}`], target: m.target, lang: m.lang, dir: "ltr" as const })), { id: "custom", label: t.p_custom, target: 108 }],
    [t],
  );
  const style = { "--deva": FONT_STACK.deva } as CSSProperties;
  return (
    <div className="mx-auto max-w-xl space-y-4 [&_[lang=hi]]:[font-family:var(--deva)] [&_[lang=pra]]:[font-family:var(--deva)] [&_[lang=sa]]:[font-family:var(--deva)] [&_[lang=sa]]:whitespace-pre-line [&_[lang=hi]]:whitespace-pre-line [&_[lang=sa]]:leading-relaxed" style={style}>
      <BeadCounter storageKey="japa-mala" presets={presets} tx={beadTx(t)} lang={lang} targets={[27, 54, 108, 1008]} />
      <p className="text-xs text-text-tertiary">{t.malaNote}</p>
    </div>
  );
}
