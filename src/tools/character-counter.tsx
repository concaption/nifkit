"use client";
import { useDeferredValue, useMemo, useState } from "react";
import { NumberField } from "@/components/ui/NumberField";
import { cn } from "@/lib/utils";
import { Panel, fmt, type ToolProps } from "./kit";
import { MiniStats } from "./_text/MiniStats";
import { PROSE_SAMPLE } from "./_text/samples";
import { TextInput } from "./_text/TextInput";
import { EMOJI } from "./_text/clean";
import { graphemes } from "./_text/text";

const GSM = "@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !\"#¤%&'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà";
const GSM_EXT = "^{}\\[~]|€\f";

function sms(s: string) {
  let gsm = true;
  let units = 0;
  for (const ch of s) {
    if (GSM.includes(ch)) units++;
    else if (GSM_EXT.includes(ch)) units += 2;
    else {
      gsm = false;
      break;
    }
  }
  if (!gsm) {
    units = s.length; // UTF-16 code units
    return { enc: "UCS-2", units, segments: units <= 70 ? (units ? 1 : 0) : Math.ceil(units / 67), per: units <= 70 ? 70 : 67 };
  }
  return { enc: "GSM-7", units, segments: units <= 160 ? (units ? 1 : 0) : Math.ceil(units / 153), per: units <= 160 ? 160 : 153 };
}

export default function CharacterCounter({ t, c }: ToolProps) {
  const [s, setS] = useState(PROSE_SAMPLE);
  const [custom, setCustom] = useState<number | null>(100);
  const text = useDeferredValue(s);
  const r = useMemo(() => {
    const chars = graphemes(text);
    return {
      chars,
      noSpaces: graphemes(text.replace(/\s/g, "")),
      codePoints: [...text].length,
      utf16: text.length,
      bytes: new TextEncoder().encode(text).length,
      letters: (text.match(/\p{L}/gu) ?? []).length,
      digits: (text.match(/\p{N}/gu) ?? []).length,
      spaces: (text.match(/\s/g) ?? []).length,
      punct: (text.match(/\p{P}/gu) ?? []).length,
      emoji: (text.match(EMOJI) ?? []).length,
      upper: (text.match(/\p{Lu}/gu) ?? []).length,
      lower: (text.match(/\p{Ll}/gu) ?? []).length,
      lines: text ? text.split("\n").length : 0,
      sms: sms(text),
    };
  }, [text]);
  const limits: [string, number][] = [
    [t.limitX, 280],
    [t.limitMetaTitle, 60],
    [t.limitMetaDesc, 160],
    [t.limitInstagram, 2200],
    [t.limitLinkedIn, 3000],
    [t.limitYouTubeTitle, 100],
  ];
  return (
    <div className="space-y-4">
      <MiniStats
        items={[
          [t.characters, r.chars.toLocaleString()],
          [t.noSpaces, r.noSpaces.toLocaleString()],
          [t.bytes, r.bytes.toLocaleString(), "UTF-8"],
          [t.lines, r.lines.toLocaleString()],
        ]}
      />
      <TextInput value={s} set={setS} c={c} openLabel={t.openFile} placeholder={t.placeholder} example={PROSE_SAMPLE} exampleLabel={t.example} />
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel>
          <h2 className="mb-3 text-sm font-medium text-text-primary">{t.breakdown}</h2>
          <dl className="grid grid-cols-2 gap-x-6 gap-y-2 text-sm">
            {(
              [
                [t.letters, r.letters],
                [t.digits, r.digits],
                [t.spaces, r.spaces],
                [t.punctuation, r.punct],
                [t.uppercase, r.upper],
                [t.lowercase, r.lower],
                [t.emoji, r.emoji],
                [t.codePoints, r.codePoints],
                [t.utf16, r.utf16],
              ] as [string, number][]
            ).map(([k, v]) => (
              <div key={k} className="flex justify-between gap-2 border-b border-border pb-1.5">
                <dt className="text-text-secondary">{k}</dt>
                <dd className="tabular-nums text-text-primary">{v.toLocaleString()}</dd>
              </div>
            ))}
            <div className="col-span-2 flex justify-between gap-2 pt-1">
              <dt className="text-text-secondary">{t.sms}</dt>
              <dd className="text-end tabular-nums text-text-primary">{fmt(t.smsValue, { n: r.sms.segments, enc: r.sms.enc, units: r.sms.units, per: r.sms.per })}</dd>
            </div>
          </dl>
        </Panel>
        <Panel>
          <h2 className="mb-3 text-sm font-medium text-text-primary">{t.limits}</h2>
          <ul className="space-y-3">
            {limits.map(([name, max]) => (
              <LimitBar key={name} name={name} n={r.chars} max={max} t={t} />
            ))}
            <li className="border-t border-border pt-3">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <label htmlFor="cc-custom" className="text-sm text-text-secondary">
                  {t.limitCustom}
                </label>
                <div className="w-40">
                  <NumberField id="cc-custom" value={custom} onChange={setCustom} min={1} allowEmpty />
                </div>
              </div>
              {custom ? <LimitBar name={t.limitCustom} n={r.chars} max={custom} t={t} bare /> : null}
            </li>
          </ul>
        </Panel>
      </div>
    </div>
  );
}

function LimitBar({ name, n, max, t, bare }: { name: string; n: number; max: number; t: Record<string, string>; bare?: boolean }) {
  const over = n > max;
  const Tag = bare ? "div" : "li";
  return (
    <Tag>
      <div className="mb-1 flex justify-between gap-2 text-sm">
        <span className="text-text-secondary">{bare ? "" : name}</span>
        <span className={cn("tabular-nums", over ? "text-semantic-error" : "text-text-primary")} dir="ltr">
          {n.toLocaleString()} / {max.toLocaleString()}
          <span className={cn("ms-1.5 text-xs", over ? "text-semantic-error" : "text-text-tertiary")}>{over ? fmt(t.over, { n: (n - max).toLocaleString() }) : fmt(t.left, { n: (max - n).toLocaleString() })}</span>
        </span>
      </div>
      <div className="h-1.5 rounded-full bg-surface-section" role="progressbar" aria-label={name} aria-valuemin={0} aria-valuemax={max} aria-valuenow={n}>
        <div className={cn("h-1.5 rounded-full transition-[width] duration-150", over ? "bg-semantic-error" : "bg-brand-primary")} style={{ width: `${Math.min(100, (n / max) * 100)}%` }} />
      </div>
    </Tag>
  );
}
