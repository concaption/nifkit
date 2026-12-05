"use client";
import { useEffect, useState } from "react";
import { Play, StopCircle } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { Slider } from "@/components/ui/Slider";
import { Check, CopyButton, DownloadButton, ErrorText, PaneHeader, fmt, type ToolProps } from "./kit";
import { ModeSwitch } from "./_converters-2/ui";

const LETTERS: Record<string, string> = {
  A: "Alfa", B: "Bravo", C: "Charlie", D: "Delta", E: "Echo", F: "Foxtrot", G: "Golf", H: "Hotel", I: "India", J: "Juliett", K: "Kilo", L: "Lima", M: "Mike",
  N: "November", O: "Oscar", P: "Papa", Q: "Quebec", R: "Romeo", S: "Sierra", T: "Tango", U: "Uniform", V: "Victor", W: "Whiskey", X: "X-ray", Y: "Yankee", Z: "Zulu",
};
const DIGITS = ["Zero", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine"];
const DIGITS_ICAO = ["Zero", "Wun", "Too", "Tree", "Fower", "Fife", "Six", "Seven", "Ait", "Niner"];
// Spoken forms of common punctuation (radio procedure words where they exist).
const PUNCT: Record<string, string> = { ".": "Stop", ",": "Comma", "-": "Dash", "/": "Slash", "@": "At", "?": "Question mark", "!": "Exclamation mark", "'": "Apostrophe", ":": "Colon", "(": "Brackets on", ")": "Brackets off", "&": "Ampersand", "+": "Plus", "=": "Equals", "_": "Underscore", "#": "Hash" };

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
const REVERSE: Record<string, string> = {};
for (const [k, v] of Object.entries(LETTERS)) REVERSE[norm(v)] = k;
REVERSE.alpha = "A";
REVERSE.juliet = "J";
REVERSE.xray = "X";
REVERSE.whisky = "W";
DIGITS.forEach((w, i) => (REVERSE[norm(w)] = String(i)));
DIGITS_ICAO.forEach((w, i) => (REVERSE[norm(w)] = String(i)));
REVERSE.nine = "9";
for (const [k, v] of Object.entries(PUNCT)) REVERSE[norm(v)] = k;
REVERSE.period = ".";
REVERSE.dot = ".";
REVERSE.decimal = ".";
REVERSE.hyphen = "-";
REVERSE.space = " ";

type Sep = "space" | "dash" | "line";

export default function NatoAlphabet({ t, c }: ToolProps) {
  const [mode, setMode] = useState<"to" | "from">("to");
  const [input, setInput] = useState("Nifkit 2026");
  const [icao, setIcao] = useState(false);
  const [sep, setSep] = useState<Sep>("space");
  const [rate, setRate] = useState(0.9);
  const [voice, setVoice] = useState("");
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [speaking, setSpeaking] = useState(false);
  const hasSpeech = typeof window !== "undefined" && "speechSynthesis" in window;

  useEffect(() => {
    if (!hasSpeech) return;
    const load = () => setVoices(speechSynthesis.getVoices().filter((v) => v.lang.toLowerCase().startsWith("en")));
    load();
    speechSynthesis.addEventListener("voiceschanged", load);
    return () => {
      speechSynthesis.removeEventListener("voiceschanged", load);
      speechSynthesis.cancel();
    };
  }, [hasSpeech]);

  const spaceWord = t.spaceWord || "(space)";
  // Words for each input character, keeping word boundaries.
  const toWords = (s: string) => {
    const words: string[] = [];
    const unknown = new Set<string>();
    for (const ch of s) {
      const up = ch.toUpperCase();
      const plain = up.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
      if (LETTERS[plain]) words.push(LETTERS[plain]);
      else if (/[0-9]/.test(ch)) words.push((icao ? DIGITS_ICAO : DIGITS)[Number(ch)]);
      else if (ch === " ") words.push(spaceWord);
      else if (ch === "\n") words.push("\n");
      else if (PUNCT[ch]) words.push(PUNCT[ch]);
      else if (ch.trim()) {
        words.push(ch);
        unknown.add(ch);
      }
    }
    return { words, unknown };
  };
  const joiner = sep === "space" ? " " : sep === "dash" ? " - " : "\n";
  let output = "";
  let err: string | null = null;
  let words: string[] = [];
  if (mode === "to") {
    const r = toWords(input);
    words = r.words.filter((w) => w !== "\n");
    output = input
      .split("\n")
      .map((line) => toWords(line).words.join(joiner))
      .join(sep === "line" ? "\n\n" : "\n")
      .trim();
    if (r.unknown.size) err = fmt(t.unknownChars, { chars: [...r.unknown].join(" ") });
  } else {
    const tokens = input.split(/[\s,;|]+|\s-\s/).filter(Boolean);
    const unknown: string[] = [];
    let out = "";
    for (const tok of tokens) {
      const n = norm(tok);
      if (tok === "(space)" || n === norm(spaceWord)) out += " ";
      else if (REVERSE[n] != null) out += REVERSE[n];
      else if (n.length === 0) continue;
      else unknown.push(tok);
    }
    output = out;
    if (unknown.length) err = fmt(t.unknownWords, { words: unknown.slice(0, 10).join(", ") });
  }

  const speak = () => {
    if (!hasSpeech) return;
    speechSynthesis.cancel();
    const list = mode === "to" ? words.filter((w) => w !== spaceWord) : [...output].map((ch) => (/[a-z]/i.test(ch) ? LETTERS[ch.toUpperCase()] : /[0-9]/.test(ch) ? (icao ? DIGITS_ICAO : DIGITS)[Number(ch)] : PUNCT[ch] ?? "")).filter(Boolean);
    if (!list.length) return;
    const v = voices.find((x) => x.voiceURI === voice);
    setSpeaking(true);
    list.forEach((w, i) => {
      const u = new SpeechSynthesisUtterance(w);
      u.lang = "en-US";
      if (v) u.voice = v;
      u.rate = rate;
      if (i === list.length - 1) u.onend = u.onerror = () => setSpeaking(false);
      speechSynthesis.speak(u);
    });
  };
  const stop = () => {
    speechSynthesis.cancel();
    setSpeaking(false);
  };

  return (
    <div className="space-y-4">
      <div className="panel flex flex-wrap items-end gap-4">
        <ModeSwitch
          value={mode}
          onChange={(m) => {
            setMode(m);
            setInput(m === "from" ? output || "Hotel Echo Lima Lima Oscar" : output || "Hello");
          }}
          label={t.direction}
          options={[
            { value: "to", label: t.toNato },
            { value: "from", label: t.fromNato },
          ]}
        />
        {mode === "to" && (
          <Select
            className="py-2.5 text-sm"
            containerClassName="w-40"
            label={t.separator}
            value={sep}
            onChange={(v) => setSep(v as Sep)}
            options={[
              { value: "space", label: t.sepSpace },
              { value: "dash", label: t.sepDash },
              { value: "line", label: t.sepLine },
            ]}
          />
        )}
        <Check label={t.icao} v={icao} set={setIcao} />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="min-w-0">
          <PaneHeader label={mode === "to" ? t.text : t.codeWords} htmlFor="nato-in">
            <Button size="sm" variant="ghost" disabled={!input} onClick={() => setInput("")}>
              {c.clear}
            </Button>
          </PaneHeader>
          <textarea id="nato-in" className="code-field min-h-40" value={input} onChange={(e) => setInput(e.target.value)} dir="auto" spellCheck={false} placeholder={mode === "to" ? t.textPh : t.codePh} />
        </div>
        <div className="min-w-0">
          <PaneHeader label={mode === "to" ? t.codeWords : t.text}>
            <DownloadButton data={output} filename="nato.txt" c={c} />
            <CopyButton text={output} c={c} />
          </PaneHeader>
          <textarea readOnly className="code-field min-h-40 bg-surface-section" value={output} dir="ltr" aria-label={c.output} />
          <ErrorText msg={err} />
        </div>
      </div>
      {hasSpeech ? (
        <div className="panel flex flex-wrap items-end gap-4">
          {speaking ? (
            <Button variant="secondary" className="gap-1.5" onClick={stop}>
              <StopCircle size={16} aria-hidden="true" />
              {t.stop}
            </Button>
          ) : (
            <Button variant="primary" className="gap-1.5" onClick={speak} disabled={!output}>
              <Play size={16} aria-hidden="true" />
              {t.speak}
            </Button>
          )}
          <div className="w-48">
            <Slider label={t.rate} value={rate} onChange={setRate} min={0.5} max={1.5} step={0.1} showValue formatValue={(v) => `${v.toFixed(1)}×`} />
          </div>
          {voices.length > 1 && (
            <Select className="py-2.5 text-sm" containerClassName="w-64" label={t.voice} value={voice} onChange={setVoice} options={[{ value: "", label: t.defaultVoice }, ...voices.map((v) => ({ value: v.voiceURI, label: `${v.name} (${v.lang})` }))]} searchable={voices.length > 12} />
          )}
        </div>
      ) : (
        <p className="text-sm text-text-tertiary">{t.noSpeech}</p>
      )}
      <div>
        <h2 className="mb-2 text-sm font-medium text-text-primary">{t.reference}</h2>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-6" dir="ltr">
          {[...Object.entries(LETTERS), ...(icao ? DIGITS_ICAO : DIGITS).map((w, i) => [String(i), w] as [string, string])].map(([k, w]) => (
            <button
              key={k}
              type="button"
              onClick={() => {
                if (!hasSpeech) return;
                speechSynthesis.cancel();
                const u = new SpeechSynthesisUtterance(w);
                u.lang = "en-US";
                u.rate = rate;
                const v = voices.find((x) => x.voiceURI === voice);
                if (v) u.voice = v;
                speechSynthesis.speak(u);
              }}
              className="flex items-baseline gap-2 rounded-xl border border-border bg-surface-card px-3 py-2 text-start shadow-xs transition-colors hover:border-border-hover focus-visible:shadow-focus focus-visible:outline-none"
              aria-label={`${k}: ${w}`}
            >
              <span className="w-4 font-mono text-base font-semibold text-brand-primary">{k}</span>
              <span className="text-sm text-text-primary">{w}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
