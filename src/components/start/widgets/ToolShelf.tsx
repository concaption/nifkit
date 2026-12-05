"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Clock, Star } from "@/components/icons";
import ToolIcon from "@/components/ToolIcon";
import { readRecentTools } from "@/components/CommandPalette";
import { usePrefs } from "@/lib/prefs";
import { useFavourites } from "@/lib/favourites";
import { cn } from "@/lib/utils";
import { Label, MUTED, useIndex, type ToolRow, type Ui } from "./common";

function ToolChips({ rows, locale, className }: { rows: ToolRow[]; locale: string; className?: string }) {
  return (
    <ul className={cn("flex flex-wrap gap-2", className)}>
      {rows.map((t) => (
        <li key={t.slug}>
          <Link
            href={`/${locale}/${t.slug}/`}
            prefetch={false}
            className="flex items-center gap-2 rounded-xl border border-border bg-surface-card/90 py-1.5 pe-3 ps-1.5 text-[13.5px] font-medium text-text-primary shadow-xs transition-[border-color,transform] duration-150 hover:-translate-y-px hover:border-border-hover focus-visible:shadow-focus focus-visible:outline-none motion-reduce:hover:translate-y-0"
          >
            <ToolIcon slug={t.slug} category={t.category} size="sm" className="!h-7 !w-7 !rounded-lg" />
            {t.name}
          </Link>
        </li>
      ))}
    </ul>
  );
}

export default function ToolShelf({ kind, locale, ui }: { kind: "favourites" | "recent"; locale: string; ui: Ui }) {
  const { favs } = useFavourites();
  const prefs = usePrefs();
  const [recent, setRecent] = useState<string[]>([]);
  useEffect(() => setRecent(readRecentTools()), []);
  const off = kind === "recent" && !prefs.recentTools;
  const list = off ? [] : kind === "favourites" ? favs : recent;
  // No favourites yet: suggest the most popular tool of each category instead of an empty row.
  const ix = useIndex(locale, list.length > 0 || kind === "favourites");
  const popular = kind === "favourites" && !list.length && ix ? ix.tools.filter((t) => t.rank === 1).slice(0, 8) : [];
  const rows: ToolRow[] = ix ? list.map((s) => ix.tools.find((t) => t.slug === s)).filter((t) => !!t) : [];
  const empty = off ? ui.startRecentOff : kind === "favourites" ? ui.startNoFavourites : ui.startNoRecent;
  return (
    <section id={kind === "favourites" ? "favourites" : undefined}>
      <Label icon={kind === "favourites" ? <Star size={13} aria-hidden="true" className="fill-current text-amber-500" /> : <Clock size={13} aria-hidden="true" />}>
        {kind === "favourites" ? ui.favourites : ui.cmdRecent}
      </Label>
      {popular.length ? (
        <>
          <p className={MUTED}>{ui.startPopular}</p>
          <ToolChips rows={popular} locale={locale} className="mt-2" />
        </>
      ) : !list.length ? (
        <p className={MUTED}>{empty}</p>
      ) : !ix ? (
        <div className="flex gap-2" aria-hidden="true">
          {list.slice(0, 4).map((s) => (
            <div key={s} className="skeleton h-10 w-36 rounded-xl" />
          ))}
        </div>
      ) : (
        <ToolChips rows={rows.slice(0, kind === "favourites" ? 24 : 6)} locale={locale} />
      )}
    </section>
  );
}
