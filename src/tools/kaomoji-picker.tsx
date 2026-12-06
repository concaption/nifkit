"use client";
import { useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { Shuffle, Star } from "@/components/icons";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { SearchInput } from "@/components/ui/SearchInput";
import { Check, ChipGroup, EmptyState, copyText, fmt, useUrlState, type ToolProps } from "./kit";
import { KAOMOJI, KAO_CATS, escapeMarkdown, needsEscape, searchKao, type Kaomoji } from "./_tk-rc-dev/kaomoji";
import { isTyping } from "./_tk-rc-dev/print";

const RECENT_KEY = "kaomoji-picker:recent";
const FAV_KEY = "kaomoji-picker:fav";
const ESC_KEY = "kaomoji-picker:escape";

function load(key: string): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(key) ?? "[]");
    return Array.isArray(v) ? v.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
}
function save(key: string, v: unknown) {
  try {
    localStorage.setItem(key, typeof v === "string" ? v : JSON.stringify(v));
  } catch {}
}

export default function KaomojiPicker({ t, c }: ToolProps) {
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("all");
  const [esc, setEsc] = useState(false);
  const [recent, setRecent] = useState<string[]>([]);
  const [fav, setFav] = useState<string[]>([]);
  const [flash, setFlash] = useState<string | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const gridRef = useRef<HTMLUListElement>(null);

  useUrlState({
    q: { value: q, set: setQ, default: "", maxLen: 60 },
    cat: { value: cat, set: (v) => setCat(v === "fav" || KAO_CATS.includes(v) ? v : "all"), default: "all" },
  });

  useEffect(() => {
    setRecent(load(RECENT_KEY).slice(0, 16));
    setFav(load(FAV_KEY));
    try {
      setEsc(localStorage.getItem(ESC_KEY) === "1");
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
    const base = cat === "all" ? KAOMOJI : cat === "fav" ? KAOMOJI.filter((k) => fav.includes(k[1])) : KAOMOJI.filter((k) => k[0] === cat);
    return searchKao(q, base);
  }, [q, cat, fav]);
  const counts = useMemo(() => {
    const m: Record<string, number> = {};
    for (const k of KAOMOJI) m[k[0]] = (m[k[0]] ?? 0) + 1;
    return m;
  }, []);

  const form = (face: string) => (esc ? escapeMarkdown(face) : face);
  const pick = (face: string) => {
    void copyText(form(face));
    setFlash(face);
    setTimeout(() => setFlash((x) => (x === face ? null : x)), 1100);
    const next = [face, ...recent.filter((x) => x !== face)].slice(0, 16);
    setRecent(next);
    save(RECENT_KEY, next);
  };
  const toggleFav = (face: string) => {
    const next = fav.includes(face) ? fav.filter((x) => x !== face) : [face, ...fav];
    setFav(next);
    save(FAV_KEY, next);
  };
  const random = () => {
    const pool = list.length ? list : KAOMOJI;
    const k = pool[Math.floor(Math.random() * pool.length)];
    pick(k[1]);
    requestAnimationFrame(() => gridRef.current?.querySelector<HTMLButtonElement>(`button[data-face="${CSS.escape(k[1])}"]`)?.focus());
  };

  const onGridKey = (e: ReactKeyboardEvent<HTMLUListElement>) => {
    const items = Array.from(gridRef.current?.querySelectorAll<HTMLButtonElement>("button[data-face]") ?? []);
    const i = items.indexOf(document.activeElement as HTMLButtonElement);
    if (i < 0) return;
    if (e.key === "f" || e.key === "F") {
      e.preventDefault();
      toggleFav(items[i].dataset.face!);
      return;
    }
    const cols = Math.max(1, Math.round((gridRef.current?.clientWidth ?? 1) / ((items[0]?.parentElement?.offsetWidth ?? 1) || 1)));
    const to = e.key === "ArrowRight" ? i + 1 : e.key === "ArrowLeft" ? i - 1 : e.key === "ArrowDown" ? i + cols : e.key === "ArrowUp" ? i - cols : e.key === "Home" ? 0 : e.key === "End" ? items.length - 1 : -2;
    if (to === -2) return;
    e.preventDefault();
    items[Math.max(0, Math.min(items.length - 1, to))]?.focus();
  };

  const cell = (k: Kaomoji) => {
    const face = k[1];
    const isFav = fav.includes(face);
    return (
      <li key={face} className="relative min-w-0">
        <button
          type="button"
          data-face={face}
          onClick={() => pick(face)}
          title={`${k[2]} (${c.copy})`}
          aria-label={`${face}, ${k[2]}`}
          className={`flex h-full min-h-[3.5rem] w-full min-w-0 items-center justify-center whitespace-pre rounded-xl border px-2 py-3 pe-7 text-center text-base leading-tight transition-colors hover:border-brand-primary/50 hover:bg-brand-primary/[0.04] focus-visible:shadow-focus focus-visible:outline-none ${flash === face ? "border-semantic-success/60 bg-semantic-success/[0.06]" : "border-border bg-surface-card"}`}
        >
          <span className="min-w-0 overflow-hidden text-ellipsis">{flash === face ? c.copied : face}</span>
        </button>
        <button
          type="button"
          onClick={() => toggleFav(face)}
          aria-pressed={isFav}
          aria-label={isFav ? fmt(t.unfav, { face }) : fmt(t.fav, { face })}
          className={`absolute end-1 top-1 inline-flex h-6 w-6 items-center justify-center rounded-md hover:bg-surface-section focus-visible:shadow-focus focus-visible:outline-none touch:h-9 touch:w-9 ${isFav ? "text-semantic-warning" : "text-text-muted"}`}
        >
          <Star size={13} aria-hidden="true" fill={isFav ? "currentColor" : "none"} />
        </button>
        {esc && needsEscape(face) && <span className="pointer-events-none absolute bottom-1 end-1.5 text-[10px] font-semibold text-brand-primary" aria-hidden="true">\</span>}
      </li>
    );
  };

  return (
    <div className="space-y-3">
      <div
        className="flex flex-wrap items-center gap-2"
        onKeyDown={(e) => {
          if (e.target !== searchRef.current) return;
          if (e.key === "Enter" && list[0]) {
            e.preventDefault();
            pick(list[0][1]);
          } else if (e.key === "ArrowDown") {
            e.preventDefault();
            gridRef.current?.querySelector<HTMLButtonElement>("button[data-face]")?.focus();
          }
        }}
      >
        <div className="min-w-0 flex-1 basis-60">
          <SearchInput inputRef={searchRef} value={q} onChange={setQ} debounceMs={0} placeholder={t.searchPh} ariaLabel={t.search} />
        </div>
        <Button size="sm" variant="secondary" className="gap-1.5" onClick={random}>
          <Shuffle size={15} aria-hidden="true" />
          {t.random}
        </Button>
      </div>

      <ChipGroup
        label={t.group}
        size="sm"
        value={cat}
        onChange={(v) => setCat(String(v))}
        options={[
          { value: "all", label: `${t.all} (${KAOMOJI.length})` },
          { value: "fav", label: `${t.favs} (${fav.length})` },
          ...KAO_CATS.map((k) => ({ value: k, label: `${t[`cat_${k}`] ?? k} (${counts[k]})` })),
        ]}
      />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <Check
          label={t.escape}
          v={esc}
          set={(v) => {
            setEsc(v);
            save(ESC_KEY, v ? "1" : "0");
          }}
        />
        <p className="text-xs text-text-tertiary" aria-live="polite">
          {fmt(t.count, { n: list.length })}
        </p>
      </div>

      {recent.length > 0 && !q && cat === "all" && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="me-1 text-xs text-text-secondary">{t.recent}</span>
          {recent.map((face) => (
            <button
              key={face}
              type="button"
              onClick={() => pick(face)}
              className="max-w-[12rem] truncate whitespace-pre rounded-lg border border-border bg-surface-card px-2 py-1 text-sm hover:border-brand-primary/50 focus-visible:shadow-focus focus-visible:outline-none"
            >
              {face}
            </button>
          ))}
        </div>
      )}

      {list.length === 0 ? (
        <EmptyState compact title={cat === "fav" && !q ? t.noFavs : fmt(t.noMatch, { q })}>
          {cat === "fav" && !q ? t.noFavsBody : null}
        </EmptyState>
      ) : (
        <ul ref={gridRef} onKeyDown={onGridKey} className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
          {list.map(cell)}
        </ul>
      )}
      <p className="flex flex-wrap items-center gap-2 text-xs text-text-tertiary">
        <Badge size="xs">{t.tip}</Badge>
        {t.keys}
      </p>
    </div>
  );
}
