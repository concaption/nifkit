"use client";
import { useEffect, useMemo, useState } from "react";
import { SearchInput } from "@/components/ui/SearchInput";
import { Spinner } from "@/components/ui/Spinner";
import { CopyButton, Panel, Segmented, copyText, fmt, type ToolProps } from "./kit";

type E = { emoji: string; name: string; slug: string; skin_tone_support: boolean; emoji_version: string; unicode_version: string };
type G = { name: string; slug: string; emojis: E[] };

const TONES = ["", "\u{1F3FB}", "\u{1F3FC}", "\u{1F3FD}", "\u{1F3FE}", "\u{1F3FF}"];
const RECENT_KEY = "nifkit-emoji-recent";

/** Put a skin tone modifier after the first code point (dropping a following VS16). */
function withTone(e: string, tone: string) {
  if (!tone) return e;
  const cps = [...e];
  const rest = cps.slice(1);
  if (rest[0] === "\uFE0F") rest.shift();
  return cps[0] + tone + rest.join("");
}

function codes(s: string) {
  return [...s].map((ch) => ch.codePointAt(0)!);
}
const hex = (n: number) => n.toString(16).toUpperCase();

function formats(s: string) {
  const cps = codes(s);
  const utf16 = [...s].flatMap((ch) => (ch.length === 2 ? [ch.charCodeAt(0), ch.charCodeAt(1)] : [ch.charCodeAt(0)]));
  const utf8 = [...new TextEncoder().encode(s)];
  return [
    ["Unicode", cps.map((n) => `U+${hex(n).padStart(4, "0")}`).join(" ")],
    ["HTML (hex)", cps.map((n) => `&#x${hex(n)};`).join("")],
    ["HTML (decimal)", cps.map((n) => `&#${n};`).join("")],
    ["CSS content", `"${cps.map((n) => `\\${hex(n)}`).join(" ")}"`],
    ["JavaScript", `"${cps.map((n) => (n > 0xffff ? `\\u{${hex(n)}}` : `\\u${hex(n).padStart(4, "0")}`)).join("")}"`],
    ["UTF-16", `"${utf16.map((n) => `\\u${hex(n).padStart(4, "0")}`).join("")}"`],
    ["Python", `"${cps.map((n) => (n > 0xffff ? `\\U${hex(n).padStart(8, "0")}` : `\\u${hex(n).padStart(4, "0")}`)).join("")}"`],
    ["UTF-8 bytes", utf8.map((b) => b.toString(16).toUpperCase().padStart(2, "0")).join(" ")],
    ["URL encoded", encodeURIComponent(s)],
  ] as const;
}

export default function EmojiPicker({ t, c }: ToolProps) {
  const [groups, setGroups] = useState<G[] | null>(null);
  const [q, setQ] = useState("");
  const [group, setGroup] = useState("all");
  const [tone, setTone] = useState(0);
  const [sel, setSel] = useState<E | null>(null);
  const [recent, setRecent] = useState<string[]>([]);
  const [flash, setFlash] = useState("");

  useEffect(() => {
    import("unicode-emoji-json/data-by-group.json").then((m) => {
      const g = (m.default ?? m) as unknown as G[];
      setGroups(g);
      setSel(g[0].emojis[0]);
    });
    try {
      setRecent(JSON.parse(localStorage.getItem(RECENT_KEY) || "[]"));
    } catch {}
  }, []);

  const all = useMemo(() => (groups ? groups.flatMap((g) => g.emojis.map((e) => ({ ...e, group: g.name }))) : []), [groups]);
  const byChar = useMemo(() => new Map(all.map((e) => [e.emoji, e])), [all]);

  const list = useMemo(() => {
    const needle = q.trim().toLowerCase();
    let items = group === "all" ? all : all.filter((e) => e.group === group);
    if (needle) {
      const chars = [...needle].filter((ch) => byChar.has(ch));
      const words = needle.split(/\s+/);
      items = items.filter((e) => e.emoji === q.trim() || chars.includes(e.emoji) || words.every((w) => e.name.includes(w) || e.slug.includes(w)));
    }
    return items;
  }, [all, byChar, q, group]);

  function pick(e: E) {
    setSel(e);
    const ch = e.skin_tone_support ? withTone(e.emoji, TONES[tone]) : e.emoji;
    copyText(ch);
    setFlash(ch);
    setTimeout(() => setFlash(""), 1200);
    const next = [e.emoji, ...recent.filter((x) => x !== e.emoji)].slice(0, 24);
    setRecent(next);
    try {
      localStorage.setItem(RECENT_KEY, JSON.stringify(next));
    } catch {}
  }

  if (!groups)
    return (
      <div className="grid min-h-40 place-items-center">
        <Spinner />
      </div>
    );

  const shownSel = sel ? (sel.skin_tone_support ? withTone(sel.emoji, TONES[tone]) : sel.emoji) : "";
  const selGroup = sel ? (all.find((e) => e.emoji === sel.emoji) as (E & { group: string }) | undefined)?.group : "";

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
      <div className="min-w-0 space-y-3">
        <Panel className="space-y-3">
          <SearchInput value={q} onChange={setQ} placeholder={t.search} ariaLabel={t.search} debounceMs={80} />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1" role="radiogroup" aria-label={t.skinTone}>
              {TONES.map((tn, i) => (
                <button key={i} type="button" role="radio" aria-checked={tone === i} aria-label={t[`tone${i}`]} onClick={() => setTone(i)} className={`grid h-9 w-9 place-items-center rounded-lg text-xl ${tone === i ? "bg-brand-primary-light ring-2 ring-brand-primary" : "hover:bg-surface-section"}`}>
                  {withTone("\u{1F44B}", tn)}
                </button>
              ))}
            </div>
            <span className="text-xs text-text-tertiary">{fmt(t.count, { n: list.length })}</span>
          </div>
          <Segmented label={t.group} value={group} onChange={setGroup} options={[{ value: "all", label: t.all }, ...groups.map((g) => ({ value: g.name, label: g.emojis[0].emoji + " " + (t[g.slug] ?? g.name) }))]} />
        </Panel>
        {recent.length > 0 && !q && (
          <div className="space-y-1">
            <span className="text-xs font-medium text-text-tertiary">{t.recent}</span>
            <div className="flex flex-wrap gap-0.5">
              {recent.map((r) => {
                const e = byChar.get(r);
                return e ? (
                  <button key={r} type="button" title={e.name} aria-label={e.name} onClick={() => pick(e)} className="grid h-10 w-10 place-items-center rounded-lg text-2xl hover:bg-surface-section">
                    {e.skin_tone_support ? withTone(e.emoji, TONES[tone]) : e.emoji}
                  </button>
                ) : null;
              })}
            </div>
          </div>
        )}
        <div className="max-h-[560px] overflow-y-auto rounded-2xl border border-border bg-surface-card p-2">
          {list.length === 0 ? (
            <p className="p-6 text-center text-sm text-text-tertiary">{t.none}</p>
          ) : (
            <div className="grid grid-cols-[repeat(auto-fill,minmax(44px,1fr))] gap-0.5">
              {list.map((e) => (
                <button key={e.emoji} type="button" title={e.name} aria-label={e.name} onClick={() => pick(e)} className={`grid h-11 place-items-center rounded-lg text-[26px] leading-none transition-colors hover:bg-surface-section focus-visible:shadow-focus focus-visible:outline-none ${sel?.emoji === e.emoji ? "bg-brand-primary-light" : ""}`}>
                  {e.skin_tone_support ? withTone(e.emoji, TONES[tone]) : e.emoji}
                </button>
              ))}
            </div>
          )}
        </div>
        <p className="text-xs text-text-tertiary" aria-live="polite">
          {flash ? fmt(t.copiedEmoji, { e: flash }) : t.clickHint}
        </p>
      </div>
      {sel && (
        <Panel className="space-y-3 lg:sticky lg:top-20 lg:self-start">
          <div className="flex items-center gap-4">
            <span className="text-6xl leading-none">{shownSel}</span>
            <div className="min-w-0">
              <p className="font-semibold capitalize text-text-primary">{sel.name}</p>
              <p className="text-xs text-text-tertiary">
                {selGroup} · {fmt(t.version, { v: sel.emoji_version })}
              </p>
              <p className="font-mono text-xs text-text-tertiary" dir="ltr">
                :{sel.slug}:
              </p>
            </div>
          </div>
          <CopyButton text={shownSel} c={c} variant="primary" size="md" />
          <dl className="divide-y divide-border rounded-xl border border-border text-sm">
            {formats(shownSel).map(([k, v]) => (
              <div key={k} className="flex items-center gap-2 px-3 py-2">
                <dt className="w-28 shrink-0 text-xs text-text-tertiary">{k}</dt>
                <dd className="min-w-0 flex-1 break-all font-mono text-[12px] text-text-primary" dir="ltr">
                  {v}
                </dd>
                <button type="button" onClick={() => copyText(v)} className="shrink-0 rounded-md px-1.5 py-0.5 text-xs text-brand-primary hover:bg-brand-primary-light">
                  {c.copy}
                </button>
              </div>
            ))}
          </dl>
        </Panel>
      )}
    </div>
  );
}
