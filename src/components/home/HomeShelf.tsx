"use client";
// "Your tools": favourites and recently opened tools, stored only in this browser. Hidden until there is something to show.
import Link from "next/link";
import { useEffect, useState } from "react";
import { Clock, File as FileIcon, Paperclip, Star } from "@/components/icons";
import { useRecentFiles } from "@/lib/recent-files";
import type ToolIconType from "@/components/ToolIcon";
import { loadIndex, readRecentTools, type SearchIndex } from "@/lib/palette";
import { useFavourites } from "@/lib/favourites";
import type { Category } from "@/lib/tools";

type Row = { slug: string; category: Category; name: string };

export default function HomeShelf({ locale, favouritesLabel, recentLabel, filesLabel }: { locale: string; favouritesLabel: string; recentLabel: string; filesLabel: string }) {
  const { favs } = useFavourites();
  const files = useRecentFiles();
  const [recent, setRecent] = useState<string[]>([]);
  const [index, setIndex] = useState<Map<string, Row> | null>(null);
  // The tool icon set is fetched with the index, only for visitors who have something on the shelf.
  const [ToolIcon, setToolIcon] = useState<typeof ToolIconType | null>(null);
  useEffect(() => setRecent(readRecentTools()), []);
  const need = favs.length > 0 || recent.length > 0 || files.length > 0;
  useEffect(() => {
    if (!need || index) return;
    Promise.all([loadIndex(locale), import("@/components/ToolIcon")])
      .then(([ix, mod]: [SearchIndex, { default: typeof ToolIconType }]) => {
        setToolIcon(() => mod.default);
        setIndex(new Map(ix.tools.map(([slug, category, name]) => [slug, { slug, category, name }])));
      })
      .catch(() => {});
  }, [need, index, locale]);
  // "Open Nifkit to: Favourites" lands on /<locale>/#favourites; the shelf renders late, so scroll once it is here.
  useEffect(() => {
    if (index && location.hash === "#favourites") document.getElementById("favourites")?.scrollIntoView({ block: "start" });
  }, [index]);
  if (!need || !index || !ToolIcon) return null;
  const rows = (list: string[]) => list.map((s) => index.get(s)).filter((x): x is Row => !!x);
  const groups = [
    { id: "fav", label: favouritesLabel, icon: Star, items: rows(favs).slice(0, 12) },
    { id: "recent", label: recentLabel, icon: Clock, items: rows(recent.filter((s) => !favs.includes(s))).slice(0, 6) },
  ].filter((g) => g.items.length > 0);
  if (!groups.length && !files.length) return null;
  return (
    <section className="animate-rise space-y-4 pb-8" aria-label={[...groups.map((g) => g.label), ...(files.length ? [filesLabel] : [])].join(", ")}>
      {groups.map(({ id, label, icon: Icon, items }) => (
        <div key={id} id={id === "fav" ? "favourites" : undefined} className="scroll-mt-20">
          <h2 className="mb-2 flex items-center gap-1.5 text-[13px] font-semibold text-text-secondary">
            <Icon size={14} aria-hidden="true" className={id === "fav" ? "fill-current text-star" : ""} />
            {label}
          </h2>
          <ul className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0">
            {items.map((t) => (
              <li key={t.slug} className="shrink-0">
                <Link
                  href={`/${locale}/${t.slug}/`}
                  prefetch={false}
                  className="flex items-center gap-2 rounded-xl border border-border bg-surface-card py-1.5 pe-3 ps-1.5 text-[13px] font-medium text-text-primary shadow-xs transition-[border-color,transform] duration-150 hover:-translate-y-px hover:border-border-hover focus-visible:shadow-focus focus-visible:outline-none motion-reduce:hover:translate-y-0"
                >
                  <ToolIcon slug={t.slug} category={t.category} size="sm" className="!h-7 !w-7 !rounded-lg" />
                  {t.name}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ))}
      {files.length > 0 && (
        <div>
          <h2 className="mb-2 flex items-center gap-1.5 text-[13px] font-semibold text-text-secondary">
            <Paperclip size={14} aria-hidden="true" />
            {filesLabel}
          </h2>
          <ul className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0">
            {files.slice(0, 8).map((f) => {
              const tool = index.get(f.tool);
              if (!tool) return null;
              return (
                <li key={f.id} className="shrink-0">
                  <Link
                    href={`/${locale}/${f.tool}/${f.stored ? `?reopen=${f.id}` : ""}`}
                    prefetch={false}
                    title={`${f.name} · ${tool.name}`}
                    className="flex max-w-[260px] items-center gap-2 rounded-xl border border-border bg-surface-card py-1.5 pe-3 ps-1.5 text-[13px] text-text-primary shadow-xs transition-[border-color,transform] duration-150 hover:-translate-y-px hover:border-border-hover focus-visible:shadow-focus focus-visible:outline-none motion-reduce:hover:translate-y-0"
                  >
                    {f.thumb ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={f.thumb} alt="" className="h-7 w-7 shrink-0 rounded-lg object-cover" />
                    ) : (
                      <ToolIcon slug={f.tool} category={tool.category} size="sm" className="!h-7 !w-7 !rounded-lg" />
                    )}
                    <span className="min-w-0">
                      <span className="block truncate font-medium" dir="auto">{f.name}</span>
                      <span className="block truncate text-xs text-text-tertiary">{tool.name}</span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </section>
  );
}
