"use client";
import { useState } from "react";
import { Select } from "@/components/ui/Select";
import { Controls, CopyButton, Field, Panel, Stat, Stats, fmt, type ToolProps } from "./kit";
import { KV } from "./_utilities-2/ui";
import { nf } from "./_utilities-2/num";

const UNIT: Record<string, number> = {
  w: 604800, wk: 604800, week: 604800, weeks: 604800,
  d: 86400, day: 86400, days: 86400,
  h: 3600, hr: 3600, hrs: 3600, hour: 3600, hours: 3600,
  m: 60, min: 60, mins: 60, minute: 60, minutes: 60,
  s: 1, sec: 1, secs: 1, second: 1, seconds: 1,
  ms: 0.001,
};

/** Parse one duration to seconds. Returns null if not understood. */
function parseDuration(raw: string, bare: number): number | null {
  const s = raw.trim().toLowerCase();
  if (!s) return null;
  // ISO 8601: P1DT2H30M, PT90M, P2W
  let m = s.match(/^p(?:(\d+(?:\.\d+)?)y)?(?:(\d+(?:\.\d+)?)m)?(?:(\d+(?:\.\d+)?)w)?(?:(\d+(?:\.\d+)?)d)?(?:t(?:(\d+(?:\.\d+)?)h)?(?:(\d+(?:\.\d+)?)m)?(?:(\d+(?:\.\d+)?)s)?)?$/);
  if (m && s !== "p" && s !== "pt") {
    const [, y, mo, w, d, h, mi, se] = m.map((x) => (x ? Number(x) : 0));
    return y * 31536000 + mo * 2592000 + w * 604800 + d * 86400 + h * 3600 + mi * 60 + se;
  }
  // Clock: [d.]h:mm[:ss[.fff]] or mm:ss
  m = s.match(/^(?:(\d+)[.d ]\s*)?(\d+):(\d{1,2})(?::(\d{1,2}(?:\.\d+)?))?$/);
  if (m) {
    const d = Number(m[1] ?? 0), a = Number(m[2]), b = Number(m[3]);
    if (m[4] !== undefined) return d * 86400 + a * 3600 + b * 60 + Number(m[4]);
    return d * 86400 + a * 3600 + b * 60;
  }
  if (/^\d+(\.\d+)?$/.test(s)) return Number(s) * bare;
  // Unit list: 1h 30m, 2 days 4 hours, 1.5h
  const re = /(\d+(?:\.\d+)?)\s*([a-z]+)/g;
  let total = 0;
  let any = false;
  for (const x of s.matchAll(re)) {
    const u = UNIT[x[2]];
    if (u === undefined) return null;
    total += Number(x[1]) * u;
    any = true;
  }
  const leftover = s.replace(re, "").replace(/\band\b|[\s,+]/g, "");
  return any && !leftover ? total : null;
}

function iso(sec: number) {
  const neg = sec < 0;
  let a = Math.abs(Math.round(sec * 1000) / 1000);
  const d = Math.floor(a / 86400);
  a -= d * 86400;
  const h = Math.floor(a / 3600);
  a -= h * 3600;
  const m = Math.floor(a / 60);
  const s = Math.round((a - m * 60) * 1000) / 1000;
  let out = "P" + (d ? `${d}D` : "");
  const tp = (h ? `${h}H` : "") + (m ? `${m}M` : "") + (s ? `${s}S` : "");
  out += tp ? `T${tp}` : d ? "" : "T0S";
  return (neg ? "-" : "") + out;
}

function clockFmt(sec: number) {
  const neg = sec < 0;
  let a = Math.abs(Math.round(sec));
  const h = Math.floor(a / 3600);
  a %= 3600;
  return `${neg ? "-" : ""}${h}:${String(Math.floor(a / 60)).padStart(2, "0")}:${String(a % 60).padStart(2, "0")}`;
}

export default function DurationCalculator({ t, c }: ToolProps) {
  const [text, setText] = useState("1h 30m\n2:20:00\n45m\n- 15m");
  const [bare, setBare] = useState("60");
  const lines = text.split(/\r?\n/);
  let total = 0;
  const parsed = lines.map((l) => {
    const tr = l.trim();
    if (!tr) return { l, v: null as number | null, sign: 1, empty: true };
    const sign = /^[-−]/.test(tr) ? -1 : 1;
    const body = tr.replace(/^[-−+]\s*/, "");
    const v = parseDuration(body, Number(bare));
    if (v !== null) total += sign * v;
    return { l, v, sign, empty: false };
  });
  const bad = parsed.filter((p) => !p.empty && p.v === null).length;
  const a = Math.abs(total);
  const d = Math.floor(a / 86400), h = Math.floor((a % 86400) / 3600), m = Math.floor((a % 3600) / 60), s = Math.round(a % 60);
  const human = `${total < 0 ? "-" : ""}${[d && `${d}${t.dShort}`, h && `${h}${t.hShort}`, m && `${m}${t.mShort}`, (s || !(d || h || m)) && `${s}${t.sShort}`].filter(Boolean).join(" ")}`;

  return (
    <div className="space-y-4">
      <Controls>
        <Select
          label={t.bare}
          value={bare}
          onChange={setBare}
          containerClassName="w-full sm:w-48"
          options={[
            { value: "1", label: t.seconds },
            { value: "60", label: t.minutes },
            { value: "3600", label: t.hours },
            { value: "86400", label: t.days },
          ]}
        />
      </Controls>
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel>
          <Field label={t.input} hint={t.hint}>
            <textarea className="code-field min-h-64" dir="ltr" value={text} onChange={(e) => setText(e.target.value)} spellCheck={false} aria-label={t.input} />
          </Field>
          {bad > 0 && <p className="mt-2 text-sm text-semantic-warning">{fmt(t.skipped, { n: bad })}</p>}
        </Panel>
        <Panel className="space-y-1 overflow-auto">
          <p className="mb-2 text-sm font-medium text-text-primary">{t.lines}</p>
          {parsed
            .filter((p) => !p.empty)
            .map((p, i) => (
              <div key={i} className="flex justify-between gap-3 font-mono text-[13px]" dir="ltr">
                <span className="truncate text-text-secondary">{p.l.trim()}</span>
                <span className={p.v === null ? "text-semantic-error" : "text-text-primary"}>{p.v === null ? "?" : (p.sign < 0 ? "-" : "+") + clockFmt(p.v)}</span>
              </div>
            ))}
        </Panel>
      </div>
      <Stats>
        <Stat label={t.total} value={<span dir="ltr" className="font-mono">{clockFmt(total)}</span>} hint={human} />
        <Stat label={t.hours} value={nf(total / 3600, 4)} />
        <Stat label={t.minutes} value={nf(total / 60, 2)} />
        <Stat label={t.seconds} value={nf(total, 3)} />
      </Stats>
      <KV
        rows={[
          [t.clock, clockFmt(total)],
          [t.readable, human],
          ["ISO 8601", iso(total)],
          [t.days, nf(total / 86400, 6)],
          [t.weeks, nf(total / 604800, 6)],
          [t.ms, String(Math.round(total * 1000))],
        ]}
        action={(v) => <CopyButton text={v} c={c} />}
      />
    </div>
  );
}
