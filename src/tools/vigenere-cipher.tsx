"use client";
import { useDeferredValue, useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { ArrowUpDown, ChevronDown, ChevronUp } from "@/components/icons";
import { cn } from "@/lib/utils";
import { Check, Controls, DataTable, ErrorText, KeyValue, MoreOptions, Output, Panel, PaneHeader, Segmented, TextInput, fmt, useUrlState, type ToolProps } from "./kit";
import { Bars, Mono, SeeAlso } from "./_kit-calc/ui";
import { ALPHABETS, FREQ, LANG_IOC, RANDOM_IOC, columnScores, columns, crack, kasiski, keyText, letterCodes, makeAlphabet, vigenere, type KeyMode, type Step, type Variant } from "./_kit-calc/vigenere";

type Mode = "enc" | "dec" | "crack";
const SAMPLE_PLAIN = "Meet me by the north gate of the old library at midnight. Bring the copper key and tell no one.";
const SAMPLE_CRACK =
  "Ahv mwxotypijl kvfdvy wiphv pn yjg avuiooc lvvsm vceejbx. Aoejuya tyf gvh wrt qrsm ror koe xvzcz hre ufue hvwva, blu o jtacm pfht nbg ivwzou kvwrsr koe ipqbz wzuvfbt r moeaeio. Vv dakdvvk ik gci hn ypii. Dhvo wk yerdvvk tyf gyvrv, ukf arrwscseit qcpmsfr fbt njhy h hvbjp dofese jhvth rud tbfipeu jh lw tyf qcpfw qoko tfxoik tyf jzslrhs. Evbfem zu tyf jzslrhs yhd jfse ahvn pvmoif, oek nfccuf wfvzu hddjh kv svfwen tyfa rmtvs. Hyl kvfdvy dvdwuld kp grf nfuvzug lohzs tyf afynzou, noee uvv aiuf kfblu tvfd wybh koe spok oau mswa bviwek.";
const VARIANTS: Variant[] = ["vigenere", "beaufort", "variant"];
const LANGS = ["en", "es", "fr", "de"];

export default function VigenereCipher({ t, c }: ToolProps) {
  const [mode, setMode] = useState<Mode>("enc");
  const [text, setText] = useState(SAMPLE_PLAIN);
  const [key, setKey] = useState("LANTERN");
  const [variant, setVariant] = useState<Variant>("vigenere");
  const [keyMode, setKeyMode] = useState<KeyMode>("keyword");
  const [alpha, setAlpha] = useState<"latin" | "latinDigits" | "custom">("latin");
  const [custom, setCustom] = useState("ZYXWVUTSRQPONMLKJIHGFEDCBA");
  const [keepOther, setKeepOther] = useState(true);
  const [group, setGroup] = useState(false);
  const [crackText, setCrackText] = useState(SAMPLE_CRACK);

  useUrlState({
    m: { value: mode, set: (v) => ["enc", "dec", "crack"].includes(v) && setMode(v as Mode), default: "enc" },
    key: { value: key, set: setKey, default: "LANTERN", maxLen: 100 },
    v: { value: variant, set: (v) => VARIANTS.includes(v as Variant) && setVariant(v as Variant), default: "vigenere" },
    auto: { value: keyMode === "autokey", set: (b) => setKeyMode(b ? "autokey" : "keyword"), default: false },
    abc: { value: alpha, set: (v) => ["latin", "latinDigits", "custom"].includes(v) && setAlpha(v as typeof alpha), default: "latin" },
    text: { value: mode === "crack" ? "" : text, set: setText, default: "", maxLen: 1500, format: (v) => (v && v.length <= 1500 && v !== SAMPLE_PLAIN ? v : null) },
  });

  const alphabet = useMemo(() => makeAlphabet(alpha === "custom" ? custom : ALPHABETS[alpha]), [alpha, custom]);
  const deferred = useDeferredValue(text);
  const result = useMemo(() => {
    if (!alphabet) return null;
    return vigenere(deferred, mode === "dec", { alphabet, key, variant, keyMode, keepOther: keepOther && !group, group: group ? 5 : 0 });
  }, [deferred, mode, alphabet, key, variant, keyMode, keepOther, group]);

  const swap = () => {
    if (!result) return;
    setText(result.text);
    setMode(mode === "enc" ? "dec" : "enc");
  };
  const useKey = (k: string, v: Variant) => {
    setKey(k);
    setVariant(v);
    setKeyMode("keyword");
    setAlpha("latin");
    setText(crackText);
    setMode("dec");
  };

  return (
    <div className="space-y-4">
      <Segmented
        value={mode}
        onChange={setMode}
        label={t.mode}
        options={[
          { value: "enc", label: t.encrypt },
          { value: "dec", label: t.decrypt },
          { value: "crack", label: t.crack },
        ]}
      />
      {mode === "crack" ? (
        <Cracker t={t} c={c} text={crackText} setText={setCrackText} variant={variant} setVariant={setVariant} onUse={useKey} />
      ) : (
        <>
          <Controls>
            <div className="w-56 max-sm:w-full">
              <Input label={keyMode === "autokey" ? t.primer : t.key} value={key} onChange={(e) => setKey(e.target.value)} dir="ltr" spellCheck={false} autoComplete="off" />
            </div>
            <Segmented
              label={t.keyMode}
              showLabel
              value={keyMode}
              onChange={setKeyMode}
              options={[
                { value: "keyword", label: t.keyword },
                { value: "autokey", label: t.autokey },
              ]}
            />
            <Button variant="secondary" className="gap-1.5" onClick={swap} disabled={!result?.text}>
              <ArrowUpDown size={15} aria-hidden="true" />
              {t.swap}
            </Button>
          </Controls>
          <MoreOptions c={c}>
            <Select label={t.variant} value={variant} onChange={(v) => setVariant(v as Variant)} options={VARIANTS.map((v) => ({ value: v, label: t[`v_${v}`] }))} containerClassName="w-60" />
            <Select
              label={t.alphabet}
              value={alpha}
              onChange={(v) => setAlpha(v as typeof alpha)}
              options={[
                { value: "latin", label: t.a_latin },
                { value: "latinDigits", label: t.a_latinDigits },
                { value: "custom", label: t.a_custom },
              ]}
              containerClassName="w-52"
            />
            {alpha === "custom" && (
              <div className="w-72 max-sm:w-full">
                <Input label={t.customAlphabet} value={custom} onChange={(e) => setCustom(e.target.value)} dir="ltr" spellCheck={false} />
              </div>
            )}
            <Check label={t.keepOther} v={keepOther} set={setKeepOther} />
            <Check label={t.group5} v={group} set={setGroup} />
          </MoreOptions>
          {!alphabet && <ErrorText msg={t.e_alphabet} />}
          {result?.error === "key" && <ErrorText msg={t.e_key} />}
          <div className="grid gap-4 lg:grid-cols-2">
            <TextInput value={text} set={setText} c={c} label={mode === "enc" ? t.plaintext : t.ciphertext} rows={6} example={mode === "enc" ? SAMPLE_PLAIN : undefined} />
            <Output value={result?.text ?? ""} c={c} label={mode === "enc" ? t.ciphertext : t.plaintext} filename={mode === "enc" ? "ciphertext.txt" : "plaintext.txt"} rows={6} mono={false} />
          </div>
          {result && alphabet && result.steps.length > 0 && <StepsPanel t={t} steps={result.steps} chars={alphabet.chars} decrypt={mode === "dec"} variant={variant} />}
        </>
      )}
      <SeeAlso label={t.seeAlso} items={[["caesar-cipher", t.l_caesar], ["letter-frequency", t.l_freq]]} />
    </div>
  );
}

/* ------------------------------------------------------------- steps + tabula recta */

function StepsPanel({ t, steps, chars, decrypt, variant }: { t: Record<string, string>; steps: Step[]; chars: string[]; decrypt: boolean; variant: Variant }) {
  const [sel, setSel] = useState(0);
  const shown = steps.slice(0, 60);
  const cur = shown[Math.min(sel, shown.length - 1)];
  const m = chars.length;
  const up = (s: string) => s.toUpperCase();
  const row = chars.indexOf(up(cur.key));
  const plainCh = decrypt ? cur.out : cur.inp;
  const col = chars.indexOf(up(plainCh));
  const formula = variant === "vigenere" ? (decrypt ? t.f_vigDec : t.f_vigEnc) : variant === "beaufort" ? t.f_beau : decrypt ? t.f_varDec : t.f_varEnc;
  return (
    <Panel className="space-y-3">
      <PaneHeader label={t.steps} />
      <p className="text-xs text-text-tertiary">{fmt(t.stepsHint, { n: shown.length })}</p>
      <div className="flex flex-wrap gap-1" dir="ltr">
        {shown.map((s, i) => (
          <button
            key={i}
            type="button"
            onClick={() => setSel(i)}
            aria-pressed={i === sel}
            aria-label={fmt(t.stepLabel, { i: i + 1, a: s.inp, k: s.key, b: s.out })}
            className={cn("flex w-8 flex-col items-center rounded-lg border py-1 font-mono text-[12px] leading-4 focus-visible:shadow-focus focus-visible:outline-none", i === sel ? "border-brand-primary bg-brand-primary-light" : "border-border bg-surface-section hover:border-border-hover")}
          >
            <span className="text-text-primary">{s.inp}</span>
            <span className="text-text-tertiary">{s.key}</span>
            <span className="font-semibold text-brand-primary">{s.out}</span>
          </button>
        ))}
      </div>
      {cur && (
        <p className="text-sm text-text-secondary" aria-live="polite">
          <Mono>
            {cur.inp} {decrypt ? "-" : "+"} {cur.key} ({cur.shift}) = {cur.out}
          </Mono>{" "}
          <span className="text-text-tertiary">{fmt(formula, { m })}</span>
        </p>
      )}
      {m <= 40 && (
        <div className="overflow-auto rounded-xl border border-border" dir="ltr">
          <table className="border-collapse font-mono text-[11px] leading-none" aria-label={t.tabula}>
            <thead>
              <tr>
                <th className="sticky start-0 top-0 z-10 bg-surface-section p-1" />
                {chars.map((ch, j) => (
                  <th key={j} scope="col" className={cn("sticky top-0 bg-surface-section p-1 font-semibold", j === col ? "text-brand-primary" : "text-text-tertiary")}>
                    {ch}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {chars.map((rk, i) => (
                <tr key={i}>
                  <th scope="row" className={cn("sticky start-0 bg-surface-section p-1 font-semibold", i === row ? "text-brand-primary" : "text-text-tertiary")}>
                    {rk}
                  </th>
                  {chars.map((_, j) => {
                    const v = variant === "vigenere" ? (i + j) % m : variant === "beaufort" ? (((i - j) % m) + m) % m : (((j - i) % m) + m) % m;
                    const hit = i === row && j === col;
                    const line = i === row || j === col;
                    return (
                      <td key={j} className={cn("p-1 text-center", hit ? "bg-brand-primary font-bold text-white" : line ? "bg-brand-primary-light text-text-primary" : "text-text-secondary")}>
                        {chars[v]}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {m <= 40 && <p className="text-xs text-text-tertiary">{t.tabulaHint}</p>}
    </Panel>
  );
}

/* ------------------------------------------------------------- cracker */

function Cracker({ t, c, text, setText, variant, setVariant, onUse }: { t: Record<string, string>; c: ToolProps["c"]; text: string; setText: (s: string) => void; variant: Variant; setVariant: (v: Variant) => void; onUse: (key: string, v: Variant) => void }) {
  const [lang, setLang] = useState("en");
  const [maxLen, setMaxLen] = useState<number | null>(20);
  const [len, setLen] = useState<number | null>(null);
  const [key, setKey] = useState<number[]>([]);
  const deferred = useDeferredValue(text);
  const codes = useMemo(() => letterCodes(deferred), [deferred]);
  const res = useMemo(() => (codes.length >= 20 ? crack(deferred, lang, variant, Math.max(2, Math.min(40, maxLen ?? 20))) : null), [deferred, codes.length, lang, variant, maxLen]);
  const kas = useMemo(() => (codes.length >= 20 ? kasiski(codes, 12) : null), [codes]);

  // Start from the best candidate whenever the analysis changes.
  useEffect(() => {
    const best = res?.candidates[0];
    setKey(best ? best.key : []);
    setLen(best ? best.len : null);
  }, [res]);

  const pickLength = (L: number) => {
    setLen(L);
    const cols = columns(codes, L);
    setKey(cols.map((col) => {
      const sc = columnScores(col, FREQ[lang], variant);
      return sc.indexOf(Math.min(...sc));
    }));
  };
  const nudge = (i: number, d: number) => setKey((k) => k.map((x, j) => (j === i ? (((x + d) % 26) + 26) % 26 : x)));

  const alphabet = useMemo(() => makeAlphabet(ALPHABETS.latin)!, []);
  const plain = useMemo(() => (key.length ? vigenere(deferred, true, { alphabet, key: keyText(key), variant, keyMode: "keyword", keepOther: true, group: 0 }).text : ""), [deferred, key, variant, alphabet]);
  const ranked = res ? [...res.lengths].sort((a, b) => b.score - a.score) : [];

  return (
    <div className="space-y-4">
      <TextInput value={text} set={setText} c={c} label={t.ciphertext} rows={5} example={SAMPLE_CRACK} />
      <Controls>
        <Select label={t.variant} value={variant} onChange={(v) => setVariant(v as Variant)} options={VARIANTS.map((v) => ({ value: v, label: t[`v_${v}`] }))} containerClassName="w-60 max-sm:w-full" />
        <Select label={t.language} value={lang} onChange={setLang} options={LANGS.map((l) => ({ value: l, label: t[`lang_${l}`] }))} containerClassName="w-40 max-sm:w-full" />
        <div className="w-32">
          <NumberField label={t.maxLen} value={maxLen} onChange={setMaxLen} min={2} max={40} />
        </div>
      </Controls>
      {codes.length < 20 ? (
        <p className="text-sm text-text-tertiary">{t.needMore}</p>
      ) : (
        res && (
          <>
            {codes.length < 120 && <p className="text-sm text-semantic-warning">{t.shortWarn}</p>}
            <Panel className="space-y-3">
              <PaneHeader label={t.result} />
              <div className="flex flex-wrap items-center gap-3">
                <span className="text-sm text-text-secondary">{t.key}</span>
                <div className="flex flex-wrap gap-1" dir="ltr">
                  {key.map((k, i) => (
                    <div key={i} className="flex flex-col items-center rounded-lg border border-border bg-surface-section">
                      <IconButton size="sm" label={fmt(t.nudgeUp, { i: i + 1 })} onClick={() => nudge(i, 1)}>
                        <ChevronUp />
                      </IconButton>
                      <span className="font-mono text-base font-semibold text-brand-primary">{String.fromCharCode(65 + k)}</span>
                      <IconButton size="sm" label={fmt(t.nudgeDown, { i: i + 1 })} onClick={() => nudge(i, -1)}>
                        <ChevronDown />
                      </IconButton>
                    </div>
                  ))}
                </div>
                <Button variant="primary" size="sm" onClick={() => onUse(keyText(key), variant)} disabled={!key.length}>
                  {t.useKey}
                </Button>
              </div>
              <p className="text-xs text-text-tertiary">{t.nudgeHint}</p>
              <Output value={plain} c={c} label={t.plaintext} rows={5} mono={false} filename="plaintext.txt" />
            </Panel>

            <Panel className="space-y-3">
              <PaneHeader label={t.candidates} />
              <DataTable
                caption={t.candidates}
                rows={res.candidates}
                columns={[
                  { key: "key", header: t.key, mono: true, render: (r) => keyText(r.key) },
                  { key: "len", header: t.length, numeric: true, render: (r) => r.len },
                  { key: "chi", header: t.fit, numeric: true, render: (r) => r.chi.toFixed(0) },
                  { key: "preview", header: t.preview, mono: true, render: (r) => r.preview.slice(0, 48) + "…" },
                  {
                    key: "use",
                    header: "",
                    render: (r) => (
                      <Button size="sm" variant="ghost" onClick={() => { setKey(r.key); setLen(r.len); }}>
                        {t.try}
                      </Button>
                    ),
                  },
                ]}
              />
              <p className="text-xs text-text-tertiary">{t.fitHint}</p>
            </Panel>

            <Panel className="space-y-3">
              <PaneHeader label={t.keyLength} />
              <KeyValue
                layout="grid"
                items={[
                  [t.letters, res.letters],
                  [t.ioc, `${res.ioc.toFixed(4)} (${fmt(t.iocRef, { lang: (LANG_IOC[lang] ?? 0).toFixed(4), rnd: RANDOM_IOC.toFixed(4) })})`],
                  [t.likelyLen, ranked.slice(0, 3).map((l) => l.len).join(", ")],
                ]}
              />
              <Bars
                label={t.lengthChart}
                values={res.lengths.map((l) => Math.max(0, l.score))}
                labels={res.lengths.map((l) => String(l.len))}
                mark={(i) => res.lengths[i].len === len}
                onPick={(i) => pickLength(res.lengths[i].len)}
              />
              <p className="text-xs text-text-tertiary">{t.lengthHint}</p>
              {kas && kas.repeats.length > 0 && (
                <DataTable
                  title={t.kasiski}
                  caption={t.kasiski}
                  dense
                  maxHeight="16rem"
                  rows={kas.repeats}
                  columns={[
                    { key: "seq", header: t.sequence, mono: true },
                    { key: "n", header: t.times, numeric: true, render: (r) => r.positions.length },
                    { key: "d", header: t.distances, mono: true, wrap: true, render: (r) => r.distances.join(", ") },
                  ]}
                />
              )}
            </Panel>
          </>
        )
      )}
    </div>
  );
}
