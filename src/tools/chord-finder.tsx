"use client";
// Chord finder for guitar, ukulele, bass and piano, plus a chord namer. Research and spec: memory/discovery/tool-research/chord-finder.md.
// Voicings are computed locally (see _tk-rc-life/chords.ts); sound is synthesised with Web Audio.
import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Slider } from "@/components/ui/Slider";
import { Switch } from "@/components/ui/Switch";
import { Download, Play } from "@/components/icons";
import { cn } from "@/lib/utils";
import { Chip, ChipGroup, CopyButton, ErrorText, Segmented, copyText, download, fmt, useUrlState, type ToolProps } from "./kit";
import {
  QUALITIES, ROOT_CHIPS, TUNINGS, chordName, chordNotes, diagramSvg, identify, ivLabel, midi, mod12, nameFor, parseChord, parseTab, pc, pianoNotes, tabOf, transpose, voicings,
  type Chord, type Voicing,
} from "./_tk-rc-life/chords";
import { svgPng } from "./_tk-rc-life/svgout";
import { brandHex } from "./_tk-rc-life/print";

type Inst = "guitar" | "ukulele" | "bass" | "piano";
const GUITAR_TUNINGS = TUNINGS.filter((x) => x.id !== "ukulele" && x.id !== "bass");
const NOTE_OPTIONS = ["C", "C#", "Db", "D", "Eb", "E", "F", "F#", "Gb", "G", "Ab", "A", "Bb", "B"];

// ---------- sound ----------
let audio: AudioContext | null = null;
const ctx = () => (audio ??= new AudioContext());
const freq = (m: number) => 440 * 2 ** ((m - 69) / 12);

/** Karplus-Strong plucked string. */
function pluck(m: number, when: number, gain = 0.35) {
  const ac = ctx();
  const f = freq(m);
  const len = Math.max(2, Math.round(ac.sampleRate / f));
  const dur = 2.4;
  const buf = ac.createBuffer(1, Math.round(ac.sampleRate * dur), ac.sampleRate);
  const d = buf.getChannelData(0);
  const ring = new Float32Array(len).map(() => Math.random() * 2 - 1);
  for (let i = 0, p = 0; i < d.length; i++, p = (p + 1) % len) {
    const nx = (p + 1) % len;
    const v = ring[p];
    ring[p] = 0.996 * 0.5 * (ring[p] + ring[nx]);
    d[i] = v;
  }
  const src = ac.createBufferSource();
  const g = ac.createGain();
  g.gain.value = gain;
  src.buffer = buf;
  src.connect(g).connect(ac.destination);
  src.start(when);
}

/** Simple piano-like tone: a few harmonics with a fast attack and long decay. */
function key(m: number, when: number, gain = 0.18) {
  const ac = ctx();
  const g = ac.createGain();
  g.gain.setValueAtTime(0.0001, when);
  g.gain.exponentialRampToValueAtTime(gain, when + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, when + 2.2);
  g.connect(ac.destination);
  [1, 2, 3, 4].forEach((h, i) => {
    const o = ac.createOscillator();
    const hg = ac.createGain();
    o.frequency.value = freq(m) * h;
    hg.gain.value = [1, 0.4, 0.18, 0.08][i];
    o.connect(hg).connect(g);
    o.start(when);
    o.stop(when + 2.3);
  });
}

function playMidi(notes: number[], kind: "string" | "piano", strum = true) {
  const ac = ctx();
  void ac.resume();
  const t0 = ac.currentTime + 0.03;
  notes.forEach((m, i) => (kind === "string" ? pluck(m, t0 + (strum ? i * 0.035 : 0)) : key(m, t0 + (strum ? i * 0.02 : 0))));
}

// ---------- piano drawing ----------
const BLACK = new Set([1, 3, 6, 8, 10]);
function Piano({ lo, hi, on, names, onKey, label }: { lo: number; hi: number; on: Set<number>; names: Map<number, string>; onKey?: (m: number) => void; label: string }) {
  const whites: number[] = [];
  for (let m = lo; m <= hi; m++) if (!BLACK.has(mod12(m))) whites.push(m);
  const W = 30;
  const H = 120;
  const xOf = (m: number) => whites.indexOf(BLACK.has(mod12(m)) ? m - 1 : m) * W;
  const blacks: number[] = [];
  for (let m = lo; m <= hi; m++) if (BLACK.has(mod12(m))) blacks.push(m);
  const keyProps = (m: number) =>
    onKey
      ? {
          role: "button",
          tabIndex: 0,
          "aria-pressed": on.has(m),
          "aria-label": `${nameFor(m, false)}${Math.floor(m / 12) - 1}`,
          onClick: () => onKey(m),
          onKeyDown: (e: React.KeyboardEvent) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              onKey(m);
            }
          },
          className: "cursor-pointer focus-visible:outline-none [&:focus-visible>rect]:stroke-[3] [&:focus-visible>rect]:stroke-brand-primary",
        }
      : {};
  return (
    <svg viewBox={`0 0 ${whites.length * W} ${H}`} className="w-full max-w-3xl select-none" role={onKey ? "group" : "img"} aria-label={label}>
      {whites.map((m) => (
        <g key={m} {...keyProps(m)}>
          <rect x={xOf(m) + 0.5} y={0.5} width={W - 1} height={H - 1} rx={3} className={on.has(m) ? "fill-brand-primary" : "fill-white"} stroke="#94a3b8" />
          {names.get(m) && (
            <text x={xOf(m) + W / 2} y={H - 10} textAnchor="middle" fontSize={11} fontWeight={700} className={on.has(m) ? "fill-white" : "fill-slate-700"}>
              {names.get(m)}
            </text>
          )}
        </g>
      ))}
      {blacks.map((m) => (
        <g key={m} {...keyProps(m)}>
          <rect x={xOf(m) + W * 0.68} y={0.5} width={W * 0.64} height={H * 0.62} rx={2} className={on.has(m) ? "fill-brand-primary" : "fill-slate-900"} stroke="#0f172a" />
          {names.get(m) && (
            <text x={xOf(m) + W} y={H * 0.62 - 8} textAnchor="middle" fontSize={9} fontWeight={700} className="fill-white">
              {names.get(m)}
            </text>
          )}
        </g>
      ))}
    </svg>
  );
}

export default function ChordFinder({ t, c }: ToolProps) {
  const [name, setName] = useState("C");
  const [typed, setTyped] = useState("C");
  const [inst, setInst] = useState<Inst>("guitar");
  const [tuningId, setTuningId] = useState("standard");
  const [capo, setCapo] = useState(0);
  const [lefty, setLefty] = useState(false);
  const [labels, setLabels] = useState<"notes" | "fingers">("fingers");
  const [inversion, setInversion] = useState(0);
  const [limit, setLimit] = useState(8);
  const [selIdx, setSelIdx] = useState(0);
  const [nameKeys, setNameKeys] = useState<number[]>([]);
  const [tabIn, setTabIn] = useState("");
  const [flash, setFlash] = useState("");
  const [accent, setAccent] = useState("#2563eb");
  useEffect(() => setAccent(brandHex()), []);

  useUrlState({
    c: { value: name, default: "C", maxLen: 20, set: (v: string) => { if (parseChord(v)) { setName(v); setTyped(v); } } },
    inst: { value: inst, default: "guitar", set: (v: string) => { if (v === "guitar" || v === "ukulele" || v === "bass" || v === "piano") setInst(v); } },
    tuning: { value: tuningId, default: "standard", set: (v: string) => { if (GUITAR_TUNINGS.some((x) => x.id === v)) setTuningId(v); } },
    capo: { value: String(capo), default: "0", set: (v: string) => { const n = Number(v); if (Number.isInteger(n) && n >= 0 && n <= 9) setCapo(n); } },
    lefty: { value: lefty ? "1" : "", default: "", set: (v: string) => setLefty(v === "1") },
  });

  const chord = parseChord(name);
  const typedChord = parseChord(typed);
  useEffect(() => {
    if (typedChord && chordName(typedChord) !== name) {
      setName(chordName(typedChord));
      setSelIdx(0);
      setLimit(8);
    }
  }, [typed]); // eslint-disable-line react-hooks/exhaustive-deps

  const setChord = (ch: Chord) => {
    const n = chordName(ch);
    setName(n);
    setTyped(n);
    setSelIdx(0);
    setLimit(8);
    setInversion(0);
  };

  const tuning = inst === "ukulele" ? TUNINGS.find((x) => x.id === "ukulele")! : inst === "bass" ? TUNINGS.find((x) => x.id === "bass")! : GUITAR_TUNINGS.find((x) => x.id === tuningId) ?? GUITAR_TUNINGS[0];
  const fretted = inst !== "piano";
  const flats = !!chord && (chord.root.includes("b") || chord.root === "F");
  const shapeChord = chord && capo ? transpose(chord, -capo, flats) : chord;
  const list: Voicing[] = useMemo(() => (chord && fretted ? voicings(chord, tuning, inst === "bass" ? 0 : capo, 24) : []), [chord, fretted, tuning, capo, inst]);
  const sel = list[Math.min(selIdx, Math.max(0, list.length - 1))];

  const openMidi = tuning.notes.map((n) => midi(n) + (inst === "bass" ? 0 : capo));
  const voicingMidi = (v: Voicing) => v.frets.map((f, i) => (f < 0 ? null : openMidi[i] + f)).filter((x): x is number => x != null);
  const noteNames = (v: Voicing) => {
    const notes = chord ? chordNotes(chord) : [];
    const pcsList = chord ? chord.q.ivs.map(([, s]) => mod12(pc(chord.root)! + s)) : [];
    return v.frets.map((f, i) => {
      if (f < 0) return "";
      const p = mod12(openMidi[i] + f);
      const k = pcsList.indexOf(p);
      return k >= 0 ? notes[k] : chord?.bass ?? nameFor(p, flats);
    });
  };
  const svgFor = (v: Voicing, theme: "current" | "file") =>
    diagramSvg(v, {
      title: chord ? (capo && inst !== "bass" ? `${chordName(chord)} (${chordName(shapeChord!)} shape)` : chordName(chord)) : "",
      capo: inst === "bass" ? 0 : capo,
      lefty,
      fg: theme === "current" ? "currentColor" : "#111827",
      bg: theme === "current" ? "transparent" : "#ffffff",
      dot: theme === "current" ? "#ffffff" : undefined,
      accent,
      labels: labels === "notes" ? noteNames(v) : undefined,
      fingers: labels === "fingers",
    }).replace(/ width="\d+" height="\d+"/, theme === "current" ? ' width="100%"' : "$&");

  const pianoMidi = chord ? pianoNotes(chord, inversion) : [];
  const pianoNames = new Map<number, string>();
  if (chord) {
    const notes = chordNotes(chord);
    const pcsList = chord.q.ivs.map(([, s]) => mod12(pc(chord.root)! + s));
    pianoMidi.forEach((m) => {
      const k = pcsList.indexOf(mod12(m));
      pianoNames.set(m, k >= 0 ? notes[k] : chord.bass ?? nameFor(m, flats));
    });
  }
  const lo = pianoMidi.length ? Math.min(48, 12 * Math.floor(Math.min(...pianoMidi) / 12)) : 48;
  const hi = pianoMidi.length ? Math.max(lo + 23, 12 * Math.floor(Math.max(...pianoMidi) / 12) + 11) : lo + 23;

  // ---------- namer ----------
  const tabFrets = parseTab(tabIn, tuning.notes.length);
  const namerMidi = tabIn.trim() && fretted ? (tabFrets ? tabFrets.map((f, i) => (f < 0 ? null : openMidi[i] + f)).filter((x): x is number => x != null) : []) : nameKeys;
  const namerBass = namerMidi.length ? Math.min(...namerMidi) : null;
  const named = namerMidi.length >= 2 ? identify(namerMidi, namerBass) : [];

  const done = (id: string) => {
    setFlash(id);
    window.setTimeout(() => setFlash((f) => (f === id ? "" : f)), 1300);
  };

  const qualityOptions = QUALITIES.map((q) => ({ value: q.id || "maj", label: `${q.id || "maj"} · ${q.label}` }));

  return (
    <div className="space-y-4">
      <div className="panel space-y-3">
        <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto]">
          <Input
            label={t.chordLabel}
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            placeholder="Am7, F#m7b5, D/F#"
            dir="ltr"
            autoComplete="off"
            spellCheck={false}
            error={typed.trim() && !typedChord ? t.badChord : undefined}
          />
          <div className="flex items-end">
            <Button variant="primary" className="w-full gap-1.5 sm:w-auto" disabled={!chord} onClick={() => (inst === "piano" ? playMidi(pianoMidi, "piano") : sel && playMidi(voicingMidi(sel), "string"))}>
              <Play size={15} aria-hidden="true" />
              {t.play}
            </Button>
          </div>
        </div>
        <ChipGroup
          label={t.root}
          showLabel="inline"
          size="sm"
          value={chord ? ROOT_CHIPS.find((r) => pc(r) === pc(chord.root)) ?? "" : ""}
          onChange={(r) => chord && setChord({ ...chord, root: r, bass: chord.bass })}
          options={ROOT_CHIPS.map((r) => ({ value: r, label: r, dir: "ltr" as const }))}
        />
        <div className="grid gap-3 sm:grid-cols-2">
          <Select label={t.quality} value={chord ? chord.q.id || "maj" : "maj"} onChange={(v) => chord && setChord({ ...chord, q: QUALITIES.find((q) => (q.id || "maj") === v)! })} options={qualityOptions} searchable />
          <Select label={t.bass} value={chord?.bass ?? ""} onChange={(v) => chord && setChord({ ...chord, bass: v && pc(v) !== pc(chord.root) ? v : null })} options={[{ value: "", label: t.bassNone }, ...NOTE_OPTIONS.map((n) => ({ value: n, label: `/${n}` }))]} />
        </div>
        {chord && (
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
            <dt className="text-text-secondary">{t.notes}</dt>
            <dd className="font-mono font-semibold text-text-primary" dir="ltr">
              {chordNotes(chord).join("  ")}
              {chord.bass && `  (${t.bassNote} ${chord.bass})`}
            </dd>
            <dt className="text-text-secondary">{t.formula}</dt>
            <dd className="font-mono text-text-primary" dir="ltr">
              {chord.q.ivs.map(ivLabel).join("  ")}
            </dd>
            <dt className="text-text-secondary">{t.type}</dt>
            <dd className="text-text-primary">
              <span dir="ltr">{chordName(chord)}</span> · {chord.q.label}
            </dd>
          </dl>
        )}
      </div>

      <Segmented
        value={inst}
        onChange={(v) => {
          setInst(v);
          setSelIdx(0);
          setLimit(8);
          setTabIn("");
        }}
        label={t.instrument}
        options={[{ value: "guitar", label: t.guitar }, { value: "ukulele", label: t.ukulele }, { value: "bass", label: t.bassGuitar }, { value: "piano", label: t.piano }]}
      />

      {!chord ? (
        <ErrorText variant="panel" msg={t.badChord} />
      ) : fretted ? (
        <>
          <div className="panel grid gap-x-6 gap-y-3 sm:grid-cols-2 lg:grid-cols-4">
            {inst === "guitar" && <Select label={t.tuning} value={tuningId} onChange={setTuningId} options={GUITAR_TUNINGS.map((x) => ({ value: x.id, label: x.label }))} />}
            {inst !== "bass" && <Slider label={t.capo} value={capo} onChange={setCapo} min={0} max={9} step={1} showValue formatValue={(v) => (v ? fmt(t.capoFret, { n: v }) : t.noCapo)} />}
            <div className="space-y-2">
              <Switch checked={lefty} onChange={setLefty} label={t.lefty} size="sm" />
            </div>
            <Segmented value={labels} onChange={setLabels} label={t.under} showLabel options={[{ value: "fingers", label: t.fingers }, { value: "notes", label: t.noteNames }]} />
          </div>
          {capo > 0 && inst !== "bass" && shapeChord && (
            <p className="text-sm text-text-secondary">{fmt(t.capoInfo, { shape: chordName(shapeChord), capo, sound: chordName(chord) })}</p>
          )}
          {!list.length ? (
            <ErrorText variant="panel" msg={t.noVoicing} />
          ) : (
            <>
              <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4" aria-label={t.voicings}>
                {list.slice(0, limit).map((v, i) => (
                  <li key={v.frets.join(",")}>
                    <button
                      type="button"
                      onClick={() => {
                        setSelIdx(i);
                        playMidi(voicingMidi(v), "string");
                      }}
                      aria-pressed={i === selIdx}
                      aria-label={`${chordName(chord)} ${tabOf(v.frets)}`}
                      className={cn(
                        "w-full rounded-xl border bg-surface-card p-2 text-text-primary transition-colors focus-visible:outline-2 focus-visible:outline-brand-primary",
                        i === selIdx ? "border-brand-primary ring-2 ring-brand-primary/30" : "border-border hover:border-border-hover",
                      )}
                    >
                      <span className="block [&>svg]:h-auto [&>svg]:w-full" dangerouslySetInnerHTML={{ __html: svgFor(v, "current") }} />
                      <span className="mt-1 block font-mono text-sm text-text-secondary" dir="ltr">
                        {tabOf(v.frets)}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
              {list.length > limit && (
                <Button variant="secondary" className="w-full" onClick={() => setLimit((l) => l + 8)}>
                  {fmt(t.moreVoicings, { n: list.length - limit })}
                </Button>
              )}
              {sel && (
                <div className="panel flex flex-wrap items-center gap-2">
                  <span className="me-auto text-sm text-text-secondary">
                    {t.selected} <span className="font-mono font-semibold text-text-primary" dir="ltr">{tabOf(sel.frets)}</span>
                  </span>
                  <Button size="sm" variant="secondary" onClick={() => void copyText(tabOf(sel.frets)).then(() => done("tab"))}>
                    {flash === "tab" ? c.copied : t.copyTab}
                  </Button>
                  <Button size="sm" variant="secondary" className="gap-1.5" onClick={() => download(svgFor(sel, "file"), `${chordName(chord).replace(/[/#]/g, (m) => (m === "/" ? "-over-" : "sharp"))}-${tabOf(sel.frets)}.svg`, "image/svg+xml")}>
                    <Download size={15} aria-hidden="true" />
                    SVG
                  </Button>
                  <Button size="sm" variant="secondary" className="gap-1.5" onClick={async () => download(await svgPng(svgFor(sel, "file").replace(/ width="\d+" height="\d+"/, ""), 600, 0, "#ffffff"), `${chordName(chord).replace(/[/#]/g, (m) => (m === "/" ? "-over-" : "sharp"))}.png`, "image/png")}>
                    <Download size={15} aria-hidden="true" />
                    PNG
                  </Button>
                </div>
              )}
            </>
          )}
        </>
      ) : (
        <div className="panel space-y-3">
          <ChipGroup
            label={t.inversion}
            showLabel="inline"
            size="sm"
            value={inversion}
            onChange={setInversion}
            options={chord.q.ivs.slice(0, Math.min(4, chord.q.ivs.length)).map((_, i) => ({ value: i, label: i === 0 ? t.rootPosition : fmt(t.nthInversion, { n: i }) }))}
          />
          <Piano lo={lo} hi={hi} on={new Set(pianoMidi)} names={pianoNames} label={fmt(t.pianoLabel, { chord: chordName(chord) })} />
          <p className="text-sm text-text-secondary">
            {t.pianoKeys}{" "}
            <span className="font-mono text-text-primary" dir="ltr">
              {pianoMidi.map((m) => `${pianoNames.get(m)}${Math.floor(m / 12) - 1}`).join(" ")}
            </span>
          </p>
        </div>
      )}

      <section className="panel space-y-3" aria-labelledby="cf-namer">
        <h2 id="cf-namer" className="font-semibold text-text-primary">
          {t.namerTitle}
        </h2>
        <p className="text-sm text-text-secondary">{fretted ? fmt(t.namerHintFret, { n: tuning.notes.length }) : t.namerHintPiano}</p>
        {fretted ? (
          <Input label={t.tabLabel} value={tabIn} onChange={(e) => setTabIn(e.target.value)} placeholder={tuning.notes.length === 6 ? "x32010" : "0003"} dir="ltr" autoComplete="off" spellCheck={false} error={tabIn.trim() && !tabFrets ? fmt(t.badTab, { n: tuning.notes.length }) : undefined} />
        ) : (
          <>
            <Piano lo={48} hi={71} on={new Set(nameKeys)} names={new Map(nameKeys.map((m) => [m, nameFor(m, false)]))} onKey={(m) => setNameKeys((k) => (k.includes(m) ? k.filter((x) => x !== m) : [...k, m].sort((a, b) => a - b)))} label={t.namerPiano} />
            {nameKeys.length > 0 && (
              <Button size="sm" variant="ghost" onClick={() => setNameKeys([])}>
                {c.clear}
              </Button>
            )}
          </>
        )}
        {namerMidi.length >= 2 &&
          (named.length ? (
            <div className="flex flex-wrap items-center gap-2" aria-live="polite">
              <span className="text-sm text-text-secondary">{t.itIs}</span>
              {named.slice(0, 6).map((ch, i) => (
                <Chip key={chordName(ch)} size="sm" active={i === 0} onClick={() => setChord(ch)}>
                  <span dir="ltr">{chordName(ch)}</span>
                </Chip>
              ))}
              <CopyButton text={named.slice(0, 6).map(chordName).join(", ")} c={c} />
            </div>
          ) : (
            <p className="text-sm text-text-secondary" aria-live="polite">
              {fmt(t.noName, { notes: [...new Set(namerMidi.map((m) => nameFor(m, false)))].join(" ") })}
            </p>
          ))}
      </section>
    </div>
  );
}
