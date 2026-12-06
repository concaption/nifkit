"use client";
import { useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { Badge } from "@/components/ui/Badge";
import { Input } from "@/components/ui/Input";
import { SearchInput } from "@/components/ui/SearchInput";
import { Check, ChipGroup, CopyButton, EmptyState, Segmented, copyText, fmt, useUrlState, type ToolProps } from "./kit";
import { GITMOJIS, compose, gitCommand, search, suggestFor, type Gitmoji } from "./_tk-rc-dev/gitmoji";
import { isTyping } from "./_tk-rc-dev/print";

type Style = "emoji" | "code";
type Sv = "all" | "major" | "minor" | "patch" | "none";
const RECENT_KEY = "gitmoji-picker:recent";
const SV_VARIANT = { major: "error", minor: "warning", patch: "info" } as const;

export default function GitmojiPicker({ t, c }: ToolProps) {
  const [q, setQ] = useState("");
  const [style, setStyle] = useState<Style>("emoji");
  const [sv, setSv] = useState<Sv>("all");
  const [recent, setRecent] = useState<string[]>([]);
  const [sel, setSel] = useState<Gitmoji | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const [subject, setSubject] = useState("");
  const [scope, setScope] = useState("");
  const [body, setBody] = useState("");
  const [useType, setUseType] = useState(false);
  const [breaking, setBreaking] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const gridRef = useRef<HTMLUListElement>(null);

  useUrlState({
    q: { value: q, set: setQ, default: "", maxLen: 60 },
    style: { value: style, set: (v) => setStyle(v === "code" ? "code" : "emoji"), default: "emoji" },
    sv: { value: sv, set: (v) => setSv((["major", "minor", "patch", "none"].includes(v) ? v : "all") as Sv), default: "all" },
  });

  useEffect(() => {
    try {
      const r = JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]");
      if (Array.isArray(r)) setRecent(r.filter((x) => typeof x === "string").slice(0, 12));
    } catch {}
    const on = (e: KeyboardEvent) => {
      if (e.key === "/" && !isTyping(e) && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        searchRef.current?.focus();
      }
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, []);

  const list = useMemo(() => {
    const base = sv === "all" ? GITMOJIS : GITMOJIS.filter((g) => (sv === "none" ? g[3] === null : g[3] === sv));
    return search(q, base);
  }, [q, sv]);
  const recentList = useMemo(() => recent.map((code) => GITMOJIS.find((g) => g[1] === code)).filter((g): g is Gitmoji => !!g), [recent]);
  const ideas = useMemo(() => suggestFor(subject), [subject]);

  const form = (g: Gitmoji) => (style === "code" ? `:${g[1]}:` : g[0]);
  const pick = (g: Gitmoji) => {
    void copyText(form(g));
    setSel(g);
    setFlash(g[1]);
    setTimeout(() => setFlash((x) => (x === g[1] ? null : x)), 1100);
    const next = [g[1], ...recent.filter((x) => x !== g[1])].slice(0, 12);
    setRecent(next);
    try {
      localStorage.setItem(RECENT_KEY, JSON.stringify(next));
    } catch {}
  };

  const message = compose(sel, { style, type: useType, scope, subject, body, breaking });
  const firstLine = message.split("\n")[0] ?? "";
  const tooLong = Array.from(firstLine).length > 72;

  const onGridKey = (e: ReactKeyboardEvent<HTMLUListElement>) => {
    const items = Array.from(gridRef.current?.querySelectorAll<HTMLButtonElement>("button[data-card]") ?? []);
    const i = items.indexOf(document.activeElement as HTMLButtonElement);
    if (i < 0) return;
    const cols = Math.max(1, Math.round((gridRef.current?.clientWidth ?? 1) / (items[0]?.offsetWidth || 1)));
    const to = e.key === "ArrowRight" ? i + 1 : e.key === "ArrowLeft" ? i - 1 : e.key === "ArrowDown" ? i + cols : e.key === "ArrowUp" ? i - cols : e.key === "Home" ? 0 : e.key === "End" ? items.length - 1 : -2;
    if (to === -2) return;
    e.preventDefault();
    items[Math.max(0, Math.min(items.length - 1, to))]?.focus();
  };

  const card = (g: Gitmoji) => (
    <li key={g[1]} className="min-w-0">
      <button
        type="button"
        data-card
        onClick={() => pick(g)}
        aria-label={`${g[0]} :${g[1]}: ${g[2]}`}
        className={`group flex h-full w-full min-w-0 flex-col items-start gap-1 rounded-xl border p-3 text-start transition-colors hover:border-brand-primary/50 hover:bg-brand-primary/[0.04] focus-visible:shadow-focus focus-visible:outline-none ${sel?.[1] === g[1] ? "border-brand-primary/60 bg-brand-primary/[0.05]" : "border-border bg-surface-card"}`}
      >
        <span className="flex w-full items-center justify-between gap-2">
          <span className="text-2xl leading-none" aria-hidden="true">
            {g[0]}
          </span>
          {flash === g[1] ? (
            <Badge size="xs" variant="success">
              {c.copied}
            </Badge>
          ) : g[3] ? (
            <Badge size="xs" variant={SV_VARIANT[g[3]]}>
              {t[`sv_${g[3]}`]}
            </Badge>
          ) : null}
        </span>
        <code className="max-w-full truncate font-mono text-xs font-semibold text-text-primary" dir="ltr">
          :{g[1]}:
        </code>
        <span className="text-xs leading-snug text-text-secondary">{g[2]}</span>
      </button>
    </li>
  );

  return (
    <div className="space-y-5">
      {/* Composer */}
      <section className="panel space-y-3 p-4" aria-labelledby="gm-compose">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 id="gm-compose" className="text-sm font-semibold text-text-primary">
            {t.composer}
          </h3>
          <Segmented
            label={t.style}
            value={style}
            onChange={setStyle}
            size="sm"
            options={[
              { value: "emoji", label: t.styleEmoji },
              { value: "code", label: t.styleCode },
            ]}
          />
        </div>
        <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_10rem]">
          <Input label={t.subject} value={subject} onChange={(e) => setSubject(e.target.value)} placeholder={t.subjectPh} spellCheck />
          <Input label={t.scope} value={scope} onChange={(e) => setScope(e.target.value)} placeholder={t.scopePh} dir="ltr" spellCheck={false} />
        </div>
        {ideas.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-text-secondary">{t.suggested}</span>
            {ideas.map((g) => (
              <button
                key={g[1]}
                type="button"
                onClick={() => setSel(g)}
                aria-pressed={sel?.[1] === g[1]}
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium focus-visible:shadow-focus focus-visible:outline-none ${sel?.[1] === g[1] ? "border-brand-primary bg-brand-primary/10 text-brand-primary" : "border-border bg-surface-card text-text-primary hover:border-border-hover"}`}
              >
                <span aria-hidden="true">{g[0]}</span>
                <span dir="ltr">:{g[1]}:</span>
              </button>
            ))}
          </div>
        )}
        <div className="flex flex-wrap gap-x-5">
          <Check label={t.conventional} v={useType} set={setUseType} />
          <Check label={t.breaking} v={breaking} set={setBreaking} />
        </div>
        <label className="block">
          <span className="label">{t.body}</span>
          <textarea
            value={body}
            onChange={(e) => setBody(e.target.value)}
            rows={2}
            placeholder={t.bodyPh}
            className="block w-full resize-y rounded-xl border border-border bg-surface-card px-3 py-2 text-sm text-text-primary shadow-xs placeholder:text-text-muted hover:border-border-hover focus:border-brand-primary focus:shadow-focus focus:outline-none"
          />
        </label>
        <div>
          <span className="label">{t.preview}</span>
          <pre dir="ltr" aria-live="polite" className="min-h-[2.75rem] whitespace-pre-wrap break-words rounded-xl border border-border bg-surface-section px-3 py-2 font-mono text-sm text-text-primary">
            {message || <span className="text-text-muted">{t.previewEmpty}</span>}
          </pre>
          <p className={`mt-1 text-xs ${tooLong ? "text-semantic-warning" : "text-text-tertiary"}`}>
            {fmt(tooLong ? t.tooLong : t.length, { n: Array.from(firstLine).length })}
            {!sel && ` ${t.pickHint}`}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <CopyButton text={message} c={c} variant="primary" label={t.copyMessage} />
          <CopyButton text={message ? gitCommand(message) : ""} c={c} label={t.copyCommand} />
        </div>
      </section>

      {/* Browse */}
      <section className="space-y-3" aria-labelledby="gm-browse">
        <h3 id="gm-browse" className="sr-only">
          {t.browse}
        </h3>
        <div
          onKeyDown={(e) => {
            if (e.key === "Enter" && e.target === searchRef.current && list[0]) {
              e.preventDefault();
              pick(list[0]);
            } else if (e.key === "ArrowDown" && e.target === searchRef.current) {
              e.preventDefault();
              gridRef.current?.querySelector<HTMLButtonElement>("button[data-card]")?.focus();
            }
          }}
        >
          <SearchInput inputRef={searchRef} value={q} onChange={setQ} debounceMs={0} placeholder={t.searchPh} ariaLabel={t.search} />
        </div>
        <ChipGroup
          label={t.semver}
          showLabel="inline"
          size="sm"
          value={sv}
          onChange={(v) => setSv(v as Sv)}
          options={(["all", "major", "minor", "patch", "none"] as const).map((v) => ({ value: v, label: t[`sv_${v}`] }))}
        />
        {recentList.length > 0 && !q && sv === "all" && (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="me-1 text-xs text-text-secondary">{t.recent}</span>
            {recentList.map((g) => (
              <button
                key={g[1]}
                type="button"
                onClick={() => pick(g)}
                title={`:${g[1]}: ${g[2]}`}
                aria-label={`${g[0]} :${g[1]}:`}
                className="rounded-lg border border-border bg-surface-card px-2 py-1 text-lg leading-none hover:border-brand-primary/50 focus-visible:shadow-focus focus-visible:outline-none"
              >
                {g[0]}
              </button>
            ))}
          </div>
        )}
        <p className="text-xs text-text-tertiary" aria-live="polite">
          {fmt(t.count, { n: list.length })} {style === "code" ? t.clickCode : t.clickEmoji}
        </p>
        {list.length === 0 ? (
          <EmptyState compact title={fmt(t.noMatch, { q })} />
        ) : (
          <ul ref={gridRef} onKeyDown={onGridKey} className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
            {list.map(card)}
          </ul>
        )}
        <p className="text-xs text-text-tertiary">{t.credit}</p>
      </section>
    </div>
  );
}
