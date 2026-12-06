"use client";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Select } from "@/components/ui/Select";
import { Eye, EyeOff, Minus, Plus, Shuffle, Users } from "@/components/icons";
import { Controls, ErrorText, Field, fmt, type ToolProps } from "./kit";
import { PlayersBox, PromptCard, lines, parsePlayers } from "./_party-sc/deck";
import { randInt, shuffle } from "./_random/rng";

type Preset = "mafia" | "werewolf" | "spy" | "custom";
type RoleCount = { key: string; name: string; desc: string; n: number };

/** Suggested role counts for n players. Keys map to strings r_<key> and d_<key>. */
function suggest(p: Preset, n: number): [string, number][] {
  if (p === "mafia") {
    const maf = Math.max(1, Math.floor(n / 4));
    const det = n >= 5 ? 1 : 0;
    const doc = n >= 6 ? 1 : 0;
    return [["mafia", maf], ["detective", det], ["doctor", doc], ["villager", Math.max(0, n - maf - det - doc)]];
  }
  if (p === "werewolf") {
    const wolves = Math.max(1, Math.floor(n / 4));
    const seer = n >= 5 ? 1 : 0;
    const witch = n >= 7 ? 1 : 0;
    const hunter = n >= 9 ? 1 : 0;
    return [["werewolf", wolves], ["seer", seer], ["witch", witch], ["hunter", hunter], ["villager", Math.max(0, n - wolves - seer - witch - hunter)]];
  }
  if (p === "spy") {
    const spies = n >= 9 ? 2 : 1;
    return [["spy", spies], ["agent", Math.max(0, n - spies)]];
  }
  return [];
}

export default function RoleAssigner({ t }: ToolProps) {
  const [players, setPlayers] = useState("Alex\nSam\nJordan\nRiley\nCasey\nMorgan");
  const [preset, setPreset] = useState<Preset>("mafia");
  const [custom, setCustom] = useState("Captain: 1\nTraitor: 1\nCrew: 4");
  const [counts, setCounts] = useState<Record<string, number> | null>(null);
  const [deal, setDeal] = useState<{ name: string; role: RoleCount }[] | null>(null);
  const [step, setStep] = useState(0);
  const [shown, setShown] = useState(false);
  const [modView, setModView] = useState(false);
  const [err, setErr] = useState("");
  const names = useMemo(() => parsePlayers(players).slice(0, 40), [players]);
  const location = useMemo(() => lines(t.locations), [t.locations]);

  const roles: RoleCount[] = useMemo(() => {
    if (preset === "custom")
      return lines(custom).map((l, i) => {
        const m = /^(.*?)(?:\s*[:x×*]\s*(\d+))?$/.exec(l)!;
        return { key: `c${i}`, name: m[1].trim(), desc: "", n: m[2] ? Number(m[2]) : 1 };
      });
    const base = suggest(preset, names.length);
    return base.map(([k, n]) => ({ key: k, name: t[`r_${k}`], desc: t[`d_${k}`], n: counts?.[k] ?? n }));
  }, [preset, custom, names.length, counts, t]);
  const total = roles.reduce((a, r) => a + r.n, 0);

  const start = () => {
    setErr("");
    if (names.length < 2) return setErr(t.needPlayers);
    if (total !== names.length) return setErr(fmt(t.mismatch, { r: total, p: names.length }));
    const bag = shuffle(roles.flatMap((r) => Array.from({ length: r.n }, () => r)));
    // Spy preset: everyone except spies learns the same secret location.
    const loc = location.length ? location[randInt(location.length)] : "";
    setDeal(names.map((name, i) => ({ name, role: preset === "spy" && bag[i].key === "agent" ? { ...bag[i], desc: fmt(t.d_agent, { l: loc }) } : bag[i] })));
    setStep(0);
    setShown(false);
    setModView(false);
  };
  const bump = (k: string, d: number) => setCounts((c) => ({ ...Object.fromEntries(roles.map((r) => [r.key, r.n])), ...c, [k]: Math.max(0, (c?.[k] ?? roles.find((r) => r.key === k)!.n) + d) }));

  if (deal) {
    const done = step >= deal.length;
    const cur = deal[Math.min(step, deal.length - 1)];
    return (
      <div className="space-y-4">
        {!done ? (
          <>
            <PromptCard eyebrow={fmt(t.playerOf, { i: step + 1, n: deal.length })} tone={shown ? "brand" : "plain"}>
              {shown ? (
                <span>
                  <span className="block text-sm font-normal text-text-secondary">{fmt(t.youAre, { n: cur.name })}</span>
                  <span className="mt-1 block text-3xl">{cur.role.name}</span>
                  {cur.role.desc && <span className="mt-3 block text-base font-normal text-text-secondary">{cur.role.desc}</span>}
                </span>
              ) : (
                fmt(t.passTo, { n: cur.name })
              )}
            </PromptCard>
            <div className="flex justify-center">
              {shown ? (
                <Button
                  variant="primary"
                  size="lg"
                  className="gap-1.5"
                  onClick={() => {
                    setShown(false);
                    setStep((s) => s + 1);
                  }}
                >
                  <EyeOff size={16} aria-hidden="true" />
                  {step + 1 < deal.length ? fmt(t.hidePass, { n: deal[step + 1].name }) : t.hideDone}
                </Button>
              ) : (
                <Button variant="primary" size="lg" className="gap-1.5" onClick={() => setShown(true)}>
                  <Eye size={16} aria-hidden="true" />
                  {fmt(t.reveal, { n: cur.name })}
                </Button>
              )}
            </div>
            <p className="text-center text-xs text-text-tertiary">{t.privacy}</p>
          </>
        ) : (
          <>
            <PromptCard tone="success">{t.allSet}</PromptCard>
            <div className="flex flex-wrap justify-center gap-2">
              <Button variant="secondary" className="gap-1.5" onClick={() => setModView((v) => !v)}>
                {modView ? <EyeOff size={15} aria-hidden="true" /> : <Eye size={15} aria-hidden="true" />}
                {modView ? t.hideAll : t.showAll}
              </Button>
              <Button variant="secondary" className="gap-1.5" onClick={start}>
                <Shuffle size={15} aria-hidden="true" />
                {t.redeal}
              </Button>
              <Button variant="ghost" onClick={() => setDeal(null)}>
                {t.edit}
              </Button>
            </div>
            {modView && (
              <ul className="panel divide-y divide-border p-0 text-sm" aria-live="polite">
                {deal.map((d) => (
                  <li key={d.name} className="flex justify-between gap-3 px-4 py-2">
                    <span className="text-text-primary" dir="auto">
                      {d.name}
                    </span>
                    <span className="font-medium text-text-primary" dir="auto">
                      {d.role.name}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <Controls>
        <PlayersBox value={players} onChange={(v) => (setPlayers(v), setCounts(null))} label={t.players} hint={t.playersHint} rows={6} />
        <div className="flex min-w-0 flex-1 basis-64 flex-col gap-4">
          <Select label={t.game} value={preset} onChange={(v) => (setPreset(v as Preset), setCounts(null))} containerClassName="w-full sm:w-64" options={(["mafia", "werewolf", "spy", "custom"] as Preset[]).map((p) => ({ value: p, label: t[`p_${p}`] }))} />
          {preset === "custom" ? (
            <Field label={t.customRoles} htmlFor="ra-custom" hint={t.customHint}>
              <textarea id="ra-custom" className="field resize-y" rows={5} value={custom} onChange={(e) => setCustom(e.target.value)} dir="auto" />
            </Field>
          ) : (
            <div className="space-y-2">
              {roles.map((r) => (
                <div key={r.key} className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-text-primary">{r.name}</div>
                    <div className="truncate text-xs text-text-tertiary">{r.key === "agent" ? t.d_agentShort : r.desc}</div>
                  </div>
                  <div className="flex items-center gap-1">
                    <IconButton label={fmt(t.fewer, { r: r.name })} size="sm" variant="secondary" onClick={() => bump(r.key, -1)} disabled={r.n <= 0}>
                      <Minus size={14} aria-hidden="true" />
                    </IconButton>
                    <span className="w-7 text-center text-sm tabular-nums text-text-primary">{r.n}</span>
                    <IconButton label={fmt(t.more, { r: r.name })} size="sm" variant="secondary" onClick={() => bump(r.key, 1)}>
                      <Plus size={14} aria-hidden="true" />
                    </IconButton>
                  </div>
                </div>
              ))}
            </div>
          )}
          <p className={total === names.length ? "text-xs text-text-tertiary" : "text-xs text-semantic-warning"} aria-live="polite">
            {fmt(t.totals, { r: total, p: names.length })}
          </p>
        </div>
      </Controls>
      <ErrorText msg={err} />
      <div className="flex justify-center">
        <Button variant="primary" size="lg" className="gap-1.5" onClick={start}>
          <Users size={16} aria-hidden="true" />
          {t.deal}
        </Button>
      </div>
      <p className="text-center text-xs text-text-tertiary">{t.how}</p>
    </div>
  );
}
