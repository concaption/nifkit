"use client";
// Discord timestamp generator: <t:unix:style> tags from a phrase or a picker, previewed as readers see them.
// Research and spec: memory/discovery/tool-research/discord-timestamp.md. Engine: _tk-rc-dev/discordts.ts.
import { useEffect, useMemo, useRef, useState } from "react";
import { DateTimePicker } from "@/components/ui/DatePicker";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { ChipGroup, CopyButton, ErrorText, Segmented, copyText, fmt, useUrlState, type ToolProps } from "./kit";
import { LOCALES, STYLES, findTags, fromLocalInput, localZone, offsetLabel, parseWhen, preview, tagOf, toLocalInput, zoneList, type Clock, type Style } from "./_tk-rc-dev/discordts";
import { isTyping } from "./_tk-rc-dev/print";

const PRESETS: [string, string][] = [
  ["presetNow", "now"],
  ["presetHour", "in 1 hour"],
  ["presetTonight", "tonight 20:00"],
  ["presetTomorrow", "tomorrow 9:00"],
  ["presetMonday", "next monday 9:00"],
  ["presetWeek", "in 1 week"],
];
const SAMPLE_MSG = "Raid night starts <t:1767306600:F> (<t:1767306600:R>). Sign-ups close <t:1767220200:t>.";
type Row = { key: string; code: string; tag: string; label: string; prev: string };

export default function DiscordTimestamp({ t, c }: ToolProps) {
  const [when, setWhen] = useState("now");
  const [tz, setTz] = useState("UTC");
  const [style, setStyle] = useState<Style>("F");
  const [locale, setLocale] = useState("en-US");
  const [clock, setClock] = useState<Clock>("auto");
  const [now, setNow] = useState(() => Date.now());
  const [anchor, setAnchor] = useState(() => Date.now());
  const [msg, setMsg] = useState("");
  const [copied, setCopied] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const zones = useMemo(zoneList, []);

  useEffect(() => {
    setTz(localZone());
    const nav = typeof navigator !== "undefined" ? navigator.language : "en-US";
    const hit = LOCALES.find(([id]) => id.toLowerCase() === nav.toLowerCase()) ?? LOCALES.find(([id]) => id.split("-")[0] === nav.split("-")[0]);
    if (hit) setLocale(hit[0]);
    const id = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(id);
  }, []);
  useUrlState({
    w: { value: when, set: setWhen, default: "now", maxLen: 120 },
    tz: { value: tz, set: (v) => zones.includes(v) && setTz(v), default: "" },
    s: { value: style, set: (v) => STYLES.includes(v as Style) && setStyle(v as Style), default: "F", sticky: true },
  });

  // Relative phrases are anchored to the moment they were typed, so "in 1 hour" does not drift while you look.
  useEffect(() => setAnchor(Date.now()), [when, tz]);
  const parsed = useMemo(() => parseWhen(when, anchor, tz), [when, anchor, tz]);
  const ms = parsed?.ms ?? null;
  const valid = ms !== null && isFinite(ms) && Math.abs(ms) <= 8.64e15;
  const sec = valid ? Math.floor(ms! / 1000) : 0;

  const rows: Row[] = useMemo(() => {
    if (!valid) return [];
    const out: Row[] = STYLES.map((s) => ({ key: s, code: s, tag: tagOf(sec, s), label: t[`style_${s}`], prev: preview(sec * 1000, s, locale, clock, undefined, now) }));
    out.push({ key: "combo", code: "F + R", tag: `${tagOf(sec, "F")} (${tagOf(sec, "R")})`, label: t.styleCombo, prev: `${preview(sec * 1000, "F", locale, clock, undefined, now)} (${preview(sec * 1000, "R", locale, clock, undefined, now)})` });
    return out;
  }, [valid, sec, locale, clock, now, t]);

  const doCopy = async (r: Row) => {
    await copyText(r.tag);
    setCopied(r.key);
  };
  useEffect(() => {
    if (!copied) return;
    const id = setTimeout(() => setCopied(null), 1500);
    return () => clearTimeout(id);
  }, [copied]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTyping(e) || e.ctrlKey || e.metaKey || e.altKey) return;
      const n = Number(e.key);
      if (n >= 1 && n <= rows.length) {
        e.preventDefault();
        doCopy(rows[n - 1]);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const found = useMemo(() => findTags(msg), [msg]);
  const rendered = useMemo(() => {
    const parts: (string | { text: string; raw: string })[] = [];
    let last = 0;
    for (const f of found) {
      parts.push(msg.slice(last, f.index));
      parts.push({ text: preview(f.sec * 1000, f.style, locale, clock, undefined, now), raw: f.raw });
      last = f.index + f.length;
    }
    parts.push(msg.slice(last));
    return parts;
  }, [found, msg, locale, clock, now]);

  const zoneOpts = useMemo(() => zones.map((z) => ({ value: z, label: z.replace(/_/g, " ") })), [zones]);
  const named = parsed?.zone && !parsed.zone.startsWith("fixed:") ? parsed.zone : null;

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,16rem)]">
        <Input
          ref={inputRef}
          label={t.when}
          value={when}
          maxLength={120}
          placeholder={t.whenPh}
          onChange={(e) => setWhen(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && rows.length) {
              e.preventDefault();
              doCopy(rows.find((r) => r.key === style) ?? rows[0]);
            }
          }}
          error={when.trim() && !valid ? t.errParse : undefined}
        />
        <Select label={t.zone} value={tz} onChange={setTz} options={zoneOpts} searchable />
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <ChipGroup
          label={t.presets}
          size="sm"
          onPick={(v) => setWhen(v)}
          options={PRESETS.map(([k, v]) => ({ value: v, label: t[k] }))}
        />
        <div className="w-full sm:w-64">
          <DateTimePicker label={t.pick} value={valid ? toLocalInput(sec * 1000, tz) : ""} onChange={(v) => {
            const x = fromLocalInput(v, tz);
            if (x !== null) setWhen(v.replace("T", " "));
          }} />
        </div>
      </div>
      {valid && (
        <p className="text-sm text-text-secondary" aria-live="polite">
          {fmt(t.resolved, { zone: (named ?? tz).replace(/_/g, " "), time: new Intl.DateTimeFormat(locale, { dateStyle: "full", timeStyle: "short", timeZone: named ?? tz }).format(new Date(sec * 1000)), offset: offsetLabel(sec * 1000, named ?? tz) })}
          {" · "}
          <span dir="ltr" className="font-mono">
            {sec}
          </span>
        </p>
      )}
      {!when.trim() && <ErrorText variant="panel" title={t.errEmpty} msg={t.errEmptyHint} />}

      <div className="flex flex-wrap items-end gap-3">
        <div className="w-full sm:w-56">
          <Select label={t.readerLang} value={locale} onChange={setLocale} options={LOCALES.map(([v, l]) => ({ value: v, label: l }))} />
        </div>
        <Segmented
          label={t.clock}
          showLabel
          size="sm"
          value={clock}
          onChange={setClock}
          options={[
            { value: "auto", label: t.clockAuto },
            { value: "12", label: t.clock12 },
            { value: "24", label: t.clock24 },
          ]}
        />
        <ChipGroup label={t.enterCopies} showLabel size="sm" value={style} onChange={(v) => setStyle(v as Style)} options={STYLES.map((s) => ({ value: s, label: s }))} />
      </div>

      {rows.length > 0 && (
        <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-surface-card">
          {rows.map((r, i) => (
            <li key={r.key} className={`flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2.5 sm:px-4 ${r.key === style ? "bg-brand-primary/5" : ""}`}>
              <span className="w-6 shrink-0 text-center text-xs text-text-tertiary" aria-hidden="true">
                {i + 1}
              </span>
              <div className="min-w-0 flex-1 basis-48">
                <p className="text-xs text-text-tertiary">{r.label}</p>
                <p className="break-words text-sm font-medium text-text-primary">{r.prev}</p>
              </div>
              <code dir="ltr" className="min-w-0 basis-full break-all rounded-lg bg-surface-section px-2 py-1 font-mono text-xs text-text-secondary sm:basis-auto">
                {r.tag}
              </code>
              <button type="button" onClick={() => doCopy(r)} className="shrink-0 rounded-lg border border-border px-3 py-1.5 text-sm text-text-primary hover:border-border-hover focus-visible:shadow-focus focus-visible:outline-none" aria-label={fmt(t.copyStyle, { style: r.label })}>
                {copied === r.key ? c.copied : c.copy}
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className="text-xs text-text-tertiary">{t.keysHint}</p>

      <section className="space-y-2 border-t border-border pt-4" aria-label={t.decode}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label htmlFor="dt-msg" className="label mb-0">
            {t.decode}
          </label>
          <button type="button" className="text-xs text-text-tertiary underline-offset-2 hover:underline" onClick={() => setMsg(SAMPLE_MSG)}>
            {c.trySample}
          </button>
        </div>
        <textarea id="dt-msg" dir="auto" rows={3} value={msg} onChange={(e) => setMsg(e.target.value)} placeholder={t.decodePh} className="block w-full resize-y rounded-xl border border-border bg-surface-card px-3 py-2 text-sm text-text-primary shadow-xs placeholder:text-text-muted hover:border-border-hover focus:border-brand-primary focus:shadow-focus focus:outline-none" />
        {msg.trim() && !found.length && <p className="text-sm text-text-secondary">{t.noTags}</p>}
        {found.length > 0 && (
          <>
            <p className="whitespace-pre-wrap break-words rounded-xl border border-border bg-surface-section px-3 py-2 text-sm text-text-primary">
              {rendered.map((p, i) =>
                typeof p === "string" ? (
                  p
                ) : (
                  <mark key={i} title={p.raw} className="rounded bg-brand-primary/12 px-1 text-text-primary">
                    {p.text}
                  </mark>
                ),
              )}
            </p>
            <ul className="space-y-1 text-sm">
              {found.map((f, i) => (
                <li key={i} className="flex flex-wrap items-center gap-2">
                  <code dir="ltr" className="font-mono text-xs text-text-secondary">
                    {f.raw}
                  </code>
                  <span className="text-text-primary">{new Intl.DateTimeFormat(locale, { dateStyle: "full", timeStyle: "medium", timeZone: tz }).format(new Date(f.sec * 1000))}</span>
                  <button type="button" className="text-xs text-brand-primary underline-offset-2 hover:underline" onClick={() => setWhen(String(f.sec))}>
                    {t.useThis}
                  </button>
                </li>
              ))}
            </ul>
            <CopyButton text={rendered.map((p) => (typeof p === "string" ? p : p.text)).join("")} c={c} label={t.copyRendered} />
          </>
        )}
      </section>
    </div>
  );
}
