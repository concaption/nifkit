"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { Play, StopCircle } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Slider } from "@/components/ui/Slider";
import { Field, Segmented, download, type ToolProps } from "./kit";
import { TwoPane } from "./_developer-2/ui";

const MAP: Record<string, string> = {
  A: ".-", B: "-...", C: "-.-.", D: "-..", E: ".", F: "..-.", G: "--.", H: "....", I: "..", J: ".---", K: "-.-", L: ".-..", M: "--",
  N: "-.", O: "---", P: ".--.", Q: "--.-", R: ".-.", S: "...", T: "-", U: "..-", V: "...-", W: ".--", X: "-..-", Y: "-.--", Z: "--..",
  "0": "-----", "1": ".----", "2": "..---", "3": "...--", "4": "....-", "5": ".....", "6": "-....", "7": "--...", "8": "---..", "9": "----.",
  ".": ".-.-.-", ",": "--..--", "?": "..--..", "'": ".----.", "!": "-.-.--", "/": "-..-.", "(": "-.--.", ")": "-.--.-", "&": ".-...",
  ":": "---...", ";": "-.-.-.", "=": "-...-", "+": ".-.-.", "-": "-....-", _: "..--.-", '"': ".-..-.", $: "...-..-", "@": ".--.-.",
  "À": ".--.-", "Ä": ".-.-", "Å": ".--.-", "Ç": "-.-..", "É": "..-..", "È": ".-..-", "Ñ": "--.--", "Ö": "---.", "Ü": "..--",
};
const REV: Record<string, string> = {};
for (const [k, v] of Object.entries(MAP)) if (!(v in REV)) REV[v] = k;

type Sep = "slash" | "pipe" | "space";

function encode(s: string, sep: Sep) {
  const ws = sep === "slash" ? " / " : sep === "pipe" ? " | " : "       ";
  const unknown: string[] = [];
  const out = s
    .toUpperCase()
    .split(/\r?\n/)
    .map((line) =>
      line
        .trim()
        .split(/\s+/)
        .filter(Boolean)
        .map((w) =>
          [...w]
            .map((ch) => {
              if (MAP[ch]) return MAP[ch];
              unknown.push(ch);
              return "#";
            })
            .join(" "),
        )
        .join(ws),
    )
    .join("\n");
  return { out, unknown: [...new Set(unknown)] };
}

function decode(s: string) {
  const unknown: string[] = [];
  const norm = s.replace(/[\u2022\u00b7\u2219]/g, ".").replace(/[\u2212\u2013\u2014_]/g, "-");
  const out = norm
    .split(/\r?\n/)
    .map((line) =>
      line
        .trim()
        .split(/\s*[/|]\s*|\s{3,}/)
        .map((w) =>
          w
            .trim()
            .split(/\s+/)
            .filter(Boolean)
            .map((code) => {
              if (REV[code]) return REV[code];
              unknown.push(code);
              return "?";
            })
            .join(""),
        )
        .join(" "),
    )
    .join("\n");
  return { out, unknown: [...new Set(unknown)] };
}

/** Morse timing: one unit = 1.2 / wpm seconds (PARIS standard). */
function schedule(morse: string, wpm: number) {
  const u = 1.2 / wpm;
  const tones: [number, number][] = [];
  let at = 0.05;
  const words = morse.trim().split(/\s*[/|\n]\s*|\s{3,}/);
  words.forEach((w, wi) => {
    if (wi) at += 4 * u; // 7 units between words (3 already added after the letter)
    w.trim().split(/\s+/).filter(Boolean).forEach((letter, li) => {
      if (li) at += 2 * u; // 3 units between letters
      [...letter].forEach((sym, si) => {
        if (sym !== "." && sym !== "-") return;
        if (si) at += u;
        const d = sym === "." ? u : 3 * u;
        tones.push([at, d]);
        at += d;
      });
      at += u;
    });
  });
  return { tones, total: at + 0.1 };
}

function wav(tones: [number, number][], total: number, hz: number) {
  const rate = 22050;
  const n = Math.ceil(total * rate);
  const pcm = new Int16Array(n);
  const ramp = 0.005 * rate;
  for (const [st, d] of tones) {
    const a = Math.floor(st * rate);
    const len = Math.floor(d * rate);
    for (let i = 0; i < len && a + i < n; i++) {
      const env = Math.min(1, i / ramp, (len - i) / ramp);
      pcm[a + i] = Math.round(Math.sin((2 * Math.PI * hz * i) / rate) * env * 0.6 * 32767);
    }
  }
  const buf = new ArrayBuffer(44 + n * 2);
  const v = new DataView(buf);
  const str = (o: number, s: string) => [...s].forEach((ch, i) => v.setUint8(o + i, ch.charCodeAt(0)));
  str(0, "RIFF");
  v.setUint32(4, 36 + n * 2, true);
  str(8, "WAVEfmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, rate, true);
  v.setUint32(28, rate * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  str(36, "data");
  v.setUint32(40, n * 2, true);
  new Int16Array(buf, 44).set(pcm);
  return new Blob([buf], { type: "audio/wav" });
}

const SAMPLE = "SOS Hello world";

export default function MorseCode({ t, c }: ToolProps) {
  const [dir, setDir] = useState<"enc" | "dec">("enc");
  const [input, setInput] = useState(SAMPLE);
  const [sep, setSep] = useState<Sep>("slash");
  const [wpm, setWpm] = useState(20);
  const [hz, setHz] = useState(600);
  const [playing, setPlaying] = useState(false);
  const ctx = useRef<AudioContext | null>(null);
  const stopTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const res = useMemo(() => (dir === "enc" ? encode(input, sep) : decode(input)), [dir, input, sep]);
  const morse = dir === "enc" ? res.out : input;

  function stop() {
    ctx.current?.close().catch(() => {});
    ctx.current = null;
    if (stopTimer.current) clearTimeout(stopTimer.current);
    setPlaying(false);
  }
  useEffect(() => stop, []);

  function play() {
    stop();
    const { tones, total } = schedule(morse, wpm);
    if (!tones.length) return;
    const ac = new AudioContext();
    ctx.current = ac;
    const gain = ac.createGain();
    gain.gain.value = 0;
    gain.connect(ac.destination);
    const osc = ac.createOscillator();
    osc.frequency.value = hz;
    osc.connect(gain);
    const t0 = ac.currentTime;
    for (const [st, d] of tones) {
      gain.gain.setTargetAtTime(0.5, t0 + st, 0.002);
      gain.gain.setTargetAtTime(0, t0 + st + d, 0.002);
    }
    osc.start(t0);
    osc.stop(t0 + total);
    setPlaying(true);
    stopTimer.current = setTimeout(stop, total * 1000 + 100);
  }

  function swap() {
    setInput(res.out);
    setDir(dir === "enc" ? "dec" : "enc");
  }

  return (
    <TwoPane
      example={{ label: t.example, value: dir === "enc" ? SAMPLE : encode(SAMPLE, sep).out }}
      c={c}
      input={input}
      setInput={setInput}
      output={res.out}
      inputLabel={dir === "enc" ? t.text : t.morse}
      outputLabel={dir === "enc" ? t.morse : t.text}
      outName="morse.txt"
      ltr={dir === "enc" ? "out" : "in"}
      placeholder={dir === "enc" ? t.textPh : ".... . .-.. .-.. --- / .-- --- .-. .-.. -.."}
      error={res.unknown.length ? `${t.unknown} ${res.unknown.join("  ")}` : null}
      controls={
        <>
          <Field label={t.direction}>
            <Segmented label={t.direction} value={dir} onChange={setDir} options={[{ value: "enc", label: t.toMorse }, { value: "dec", label: t.toText }]} />
          </Field>
          {dir === "enc" && (
            <Field label={t.wordSep}>
              <Segmented label={t.wordSep} value={sep} onChange={setSep} options={[{ value: "slash", label: "/" }, { value: "pipe", label: "|" }, { value: "space", label: t.spaces }]} />
            </Field>
          )}
          <Button type="button" variant="secondary" size="md" onClick={swap} disabled={!res.out}>
            {t.swap}
          </Button>
        </>
      }
      below={
        <div className="panel flex flex-wrap items-end gap-6">
          <div className="w-48">
            <Slider label={t.speed} value={wpm} onChange={setWpm} min={5} max={40} formatValue={(v) => `${v} WPM`} />
          </div>
          <div className="w-48">
            <Slider label={t.tone} value={hz} onChange={setHz} min={300} max={1000} step={10} formatValue={(v) => `${v} Hz`} />
          </div>
          <div className="flex gap-2">
            {playing ? (
              <Button type="button" variant="secondary" className="gap-1.5" onClick={stop}>
                <StopCircle size={15} aria-hidden="true" />
                {t.stop}
              </Button>
            ) : (
              <Button type="button" className="gap-1.5" onClick={play} disabled={!morse.trim()}>
                <Play size={15} aria-hidden="true" />
                {t.play}
              </Button>
            )}
            <Button
              type="button"
              variant="secondary"
              disabled={!morse.trim()}
              onClick={() => {
                const { tones, total } = schedule(morse, wpm);
                if (tones.length) download(wav(tones, total, hz), "morse.wav");
              }}
            >
              {t.wav}
            </Button>
          </div>
        </div>
      }
    />
  );
}
