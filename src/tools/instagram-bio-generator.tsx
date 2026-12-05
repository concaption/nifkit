"use client";
import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Pencil, Shuffle } from "@/components/icons";
import { cn } from "@/lib/utils";
import { Check, Controls, CopyButton, Panel, PaneHeader, fmt, type ToolProps } from "./kit";
import { randInt } from "./_random/rng";
import { CTAS, NICHES, countChars, makeBio, type Cta, type Tone } from "./_random-2/bio";

const TONES: Tone[] = ["friendly", "pro", "minimal", "bold", "playful"];
const LIMIT = 150;

function Count({ n, t }: { n: number; t: Record<string, string> }) {
  return <span className={cn("text-xs tabular-nums", n > LIMIT ? "font-semibold text-semantic-error" : n > LIMIT - 15 ? "text-semantic-warning" : "text-text-tertiary")}>{fmt(t.chars, { n, max: LIMIT })}</span>;
}

export default function InstagramBioGenerator({ t, c }: ToolProps) {
  const [name, setName] = useState("Maya");
  const [role, setRole] = useState("Travel photographer");
  const [niche, setNiche] = useState("travel");
  const [tone, setTone] = useState<Tone>("friendly");
  const [keywords, setKeywords] = useState("street photography, coffee");
  const [loc, setLoc] = useState("Lisbon");
  const [cta, setCta] = useState<Cta>("link");
  const [emoji, setEmoji] = useState(true);
  const [bios, setBios] = useState<string[]>([]);
  const [draft, setDraft] = useState("");

  const run = useCallback(() => {
    const kws = keywords
      .split(/[,;\n]+/)
      .map((k) => k.trim())
      .filter(Boolean)
      .slice(0, 6);
    const seen = new Set<string>();
    for (let i = 0; seen.size < 8 && i < 80; i++) {
      const b = makeBio({ name, role, niche, tone, keywords: kws, loc, cta, emoji }, randInt);
      // Prefer bios that fit; keep long ones only if nothing else fits.
      if (countChars(b) <= LIMIT || i > 60) seen.add(b);
    }
    setBios([...seen]);
  }, [name, role, niche, tone, keywords, loc, cta, emoji]);
  useEffect(() => {
    const id = setTimeout(run, 200);
    return () => clearTimeout(id);
  }, [run]);

  return (
    <div className="space-y-4">
      <Controls>
        <div className="w-44">
          <Input label={t.name} value={name} onChange={(e) => setName(e.target.value)} dir="auto" />
        </div>
        <div className="min-w-48 flex-1">
          <Input label={t.role} value={role} onChange={(e) => setRole(e.target.value)} placeholder={t.rolePh} dir="auto" />
        </div>
        <Select label={t.niche} value={niche} onChange={setNiche} containerClassName="w-48" options={Object.keys(NICHES).map((k) => ({ value: k, label: t[`n_${k}`] }))} />
        <Select label={t.tone} value={tone} onChange={(v) => setTone(v as Tone)} containerClassName="w-40" options={TONES.map((k) => ({ value: k, label: t[`t_${k}`] }))} />
        <div className="min-w-56 flex-1">
          <Input label={t.keywords} value={keywords} onChange={(e) => setKeywords(e.target.value)} placeholder={t.keywordsPh} dir="auto" />
        </div>
        <div className="w-40">
          <Input label={t.location} value={loc} onChange={(e) => setLoc(e.target.value)} dir="auto" />
        </div>
        <Select label={t.cta} value={cta} onChange={(v) => setCta(v as Cta)} containerClassName="w-48" options={CTAS.map((k) => ({ value: k, label: t[`c_${k}`] }))} />
        <Check label={t.emoji} v={emoji} set={setEmoji} />
        <Button variant="primary" className="gap-1.5" onClick={run}>
          <Shuffle size={15} aria-hidden="true" />
          {t.more}
        </Button>
      </Controls>
      <div className="grid gap-3 sm:grid-cols-2" aria-live="polite">
        {bios.map((b) => (
          <Panel key={b} className="flex flex-col gap-3">
            <p className="flex-1 whitespace-pre-line text-[15px] leading-6 text-text-primary" dir="auto">
              {b}
            </p>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Count n={countChars(b)} t={t} />
              <div className="flex gap-1.5">
                <Button size="sm" variant="ghost" className="gap-1.5" onClick={() => setDraft(b)}>
                  <Pencil size={14} aria-hidden="true" />
                  {t.edit}
                </Button>
                <CopyButton text={b} c={c} />
              </div>
            </div>
          </Panel>
        ))}
      </div>
      <Panel>
        <PaneHeader label={t.yourBio} htmlFor="bio-draft">
          <Count n={countChars(draft)} t={t} />
          <CopyButton text={draft} c={c} />
        </PaneHeader>
        <textarea id="bio-draft" className="field min-h-32" value={draft} onChange={(e) => setDraft(e.target.value)} placeholder={t.draftPh} dir="auto" />
      </Panel>
      <p className="text-xs text-text-tertiary">{t.note}</p>
    </div>
  );
}
