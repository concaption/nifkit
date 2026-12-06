"use client";
// In-page filter for the HTML sitemap (/<locale>/sitemap/). Progressive enhancement: the full list is static HTML;
// this only hides list items (and then empty sections) that do not match. It reads the DOM instead of taking the
// list as props, so the 1,200+ links are not serialized a second time for this component.
// Matching: localized link text plus the URL slug, so English words work in every language.
import { intlLocale } from "@/lib/i18n";
import { useEffect, useRef, useState } from "react";
import { SearchInput } from "@/components/ui/SearchInput";
import { normalize } from "@/lib/search";

type Entry = { li: HTMLElement; text: string };
const NON_LATIN = /[^\u0000-\u024f]/;

export default function SitemapFilter({ root, label, none, shown, locale }: { root: string; label: string; none: string; shown: string; locale: string }) {
  const [q, setQ] = useState("");
  const [count, setCount] = useState<number | null>(null);
  const entries = useRef<Entry[] | null>(null);

  useEffect(() => {
    const box = document.getElementById(root);
    if (!box) return;
    if (!entries.current)
      entries.current = [...box.querySelectorAll<HTMLElement>("li[data-f]")].map((li) => {
        const a = li.querySelector("a");
        const slug = (a?.getAttribute("href") ?? "").split("/").filter(Boolean).pop() ?? "";
        return { li, text: ` ${normalize(`${a?.textContent ?? ""} ${slug.replace(/-/g, " ")}`)}` };
      });
    const words = normalize(q).split(" ").filter(Boolean);
    let n = 0;
    for (const e of entries.current) {
      // Every word must start a word of the entry (or sit inside it, 3+ letters, which also covers CJK).
      const hit = words.every((w) => e.text.includes(` ${w}`) || ((w.length >= 3 || NON_LATIN.test(w)) && e.text.includes(w)));
      e.li.hidden = !hit;
      if (hit) n++;
    }
    for (const sec of box.querySelectorAll<HTMLElement>("[data-fs]")) sec.hidden = !!words.length && !sec.querySelector("li[data-f]:not([hidden])");
    setCount(words.length ? n : null);
  }, [q, root]);

  return (
    <div className="flex flex-wrap items-center gap-3">
      <SearchInput value={q} onChange={setQ} debounceMs={120} placeholder={label} ariaLabel={label} className="w-full sm:max-w-sm" />
      <p className="text-[13px] tabular-nums text-text-tertiary" aria-live="polite">
        {count === null ? "" : count ? shown.replace("{count}", new Intl.NumberFormat(intlLocale(locale)).format(count)) : none}
      </p>
    </div>
  );
}
