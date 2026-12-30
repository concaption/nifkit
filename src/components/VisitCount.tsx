"use client";
// "Your visits: 3 · All visits: 1,240" under a tool. Your own count stays in this browser. The total is a plain number on
// the Nifkit server (server/feedback/server.mjs): adding to it sends only the tool and the language, and nothing is
// counted or asked for when usage analytics are off, on key pages, or outside nifkit.com.
import { useEffect, useState } from "react";
import { Eye } from "@/components/icons";
import { analyticsAllowed } from "@/lib/analytics";
import { getPrefs, KEYS } from "@/lib/prefs";

/** Smaller totals are not shown: they say more about how new a tool is than how useful. */
const SHOW_FROM = 50;

function countMine(slug: string): number {
  if (!getPrefs().recentTools) return 0;
  try {
    const all = JSON.parse(localStorage.getItem(KEYS.visits) || "{}") as Record<string, number>;
    const mark = `nifkit:visited:${slug}`;
    // Once per tab session, so a reload is not a new visit.
    if (!sessionStorage.getItem(mark)) {
      sessionStorage.setItem(mark, "1");
      all[slug] = (Number(all[slug]) || 0) + 1;
      localStorage.setItem(KEYS.visits, JSON.stringify(all));
    }
    return Number(all[slug]) || 0;
  } catch {
    return 0;
  }
}

export default function VisitCount({ slug, locale, ui }: { slug: string; locale: string; ui: { mine: string; all: string } }) {
  const [mine, setMine] = useState(0);
  const [total, setTotal] = useState(0);

  useEffect(() => {
    setMine(countMine(slug));
    if (!analyticsAllowed()) return;
    let live = true;
    // After the tool has loaded, so the count never competes with it.
    const timer = setTimeout(() => {
      fetch("/api/feedback/use", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ slug, locale }) })
        .then((r) => (r.ok ? r.json() : null))
        .then((j: { total?: number } | null) => live && setTotal(Number(j?.total) || 0))
        .catch(() => {});
    }, 2500);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [slug, locale]);

  const parts = [mine > 0 && ui.mine.replace("{n}", mine.toLocaleString(locale)), total >= SHOW_FROM && ui.all.replace("{n}", total.toLocaleString(locale))].filter(Boolean) as string[];
  if (!parts.length) return null;
  return (
    <p data-visits="" className="flex items-center gap-1.5 text-[12px] tabular-nums text-text-secondary">
      <Eye size={14} aria-hidden="true" />
      {parts.map((p, i) => (
        <span key={i} className="flex items-center gap-1.5">
          {i > 0 && <span aria-hidden="true">·</span>}
          {p}
        </span>
      ))}
    </p>
  );
}
