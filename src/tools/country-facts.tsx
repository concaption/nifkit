"use client";
import { useEffect, useMemo, useState } from "react";
import type { Country } from "world-countries";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { SearchInput } from "@/components/ui/SearchInput";
import { Spinner } from "@/components/ui/Spinner";
import { cn } from "@/lib/utils";
import { CopyButton, ErrorText, Stat, Stats, download, fmt, type ToolProps } from "./kit";
import { nf, toCsv } from "./_finance/num";
import { intlLocale } from "@/lib/i18n";

const REGIONS = ["Africa", "Americas", "Antarctic", "Asia", "Europe", "Oceania"];

function useNames() {
  return useMemo(() => {
    try {
      const lang = typeof document !== "undefined" ? intlLocale(document.documentElement.lang) || "en" : "en";
      const dn = new Intl.DisplayNames([lang, "en"], { type: "region" });
      const ln = new Intl.DisplayNames([lang, "en"], { type: "language" });
      const cn = new Intl.DisplayNames([lang, "en"], { type: "currency" });
      return {
        region: (c: Country) => {
          const n = dn.of(c.cca2);
          return n && n !== c.cca2 ? n : c.name.common;
        },
        lang: (code: string, fallback: string) => {
          try {
            const n = ln.of(code);
            return n && n !== code ? n : fallback;
          } catch {
            return fallback;
          }
        },
        cur: (code: string, fallback: string) => {
          try {
            const n = cn.of(code);
            return n && n !== code ? n : fallback;
          } catch {
            return fallback;
          }
        },
      };
    } catch {
      return { region: (c: Country) => c.name.common, lang: (_: string, f: string) => f, cur: (_: string, f: string) => f };
    }
  }, []);
}

/** Real flag image (self-hosted SVG, lazy) so flags show on Windows too, where flag emoji render as two letters. */
function Flag({ c, className, label }: { c: Country; className?: string; label?: string }) {
  return (
    <img
      src={`/data/flags/${c.cca3.toLowerCase()}.svg`}
      alt={label ?? ""}
      aria-hidden={label ? undefined : true}
      loading="lazy"
      decoding="async"
      width={30}
      height={20}
      className={cn("inline-block shrink-0 rounded-[2px] border border-border object-cover align-[-0.2em]", className)}
    />
  );
}

const calling = (c: Country) => (c.idd.root ? (c.idd.suffixes.length === 1 ? c.idd.root + c.idd.suffixes[0] : c.idd.suffixes.length ? `${c.idd.root} (${c.idd.suffixes.slice(0, 4).join(", ")}${c.idd.suffixes.length > 4 ? ", ..." : ""})` : c.idd.root) : "-");

export default function CountryFacts({ t, c }: ToolProps) {
  const [all, setAll] = useState<Country[] | null>(null);
  const [err, setErr] = useState("");
  const [code, setCode] = useState("");
  const [q, setQ] = useState("");
  const [region, setRegion] = useState("all");
  const names = useNames();

  useEffect(() => {
    let live = true;
    import("world-countries")
      .then((m) => {
        if (!live) return;
        const list = [...(m.default as Country[])];
        setAll(list);
        // Start on the visitor's own country when the browser language names one.
        const guess = (navigator.language.split("-")[1] || "").toUpperCase();
        setCode(list.find((x) => x.cca2 === guess)?.cca3 ?? "FRA");
      })
      .catch((e) => live && setErr(String(e)));
    return () => {
      live = false;
    };
  }, []);

  const byCode = useMemo(() => new Map((all ?? []).map((x) => [x.cca3, x])), [all]);
  const sorted = useMemo(() => [...(all ?? [])].sort((a, b) => names.region(a).localeCompare(names.region(b))), [all, names]);
  const cur = byCode.get(code);
  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    return sorted.filter(
      (x) =>
        (region === "all" || x.region === region) &&
        (!s ||
          names.region(x).toLowerCase().includes(s) ||
          x.name.common.toLowerCase().includes(s) ||
          x.name.official.toLowerCase().includes(s) ||
          x.capital.some((k) => k.toLowerCase().includes(s)) ||
          x.cca2.toLowerCase() === s ||
          x.cca3.toLowerCase() === s ||
          x.altSpellings.some((a) => a.toLowerCase() === s) ||
          Object.keys(x.currencies).some((k) => k.toLowerCase() === s)),
    );
  }, [sorted, q, region, names]);

  if (err) return <ErrorText msg={err} />;
  if (!all)
    return (
      <div className="flex items-center gap-2 text-sm text-text-secondary">
        <Spinner size="sm" /> {t.loading}
      </div>
    );

  const rows: [string, string][] = cur
    ? [
        [t.official, cur.name.official],
        [t.capital, cur.capital.join(", ") || "-"],
        [t.region, [cur.region, cur.subregion].filter(Boolean).join(" / ")],
        [t.area, cur.area > 0 ? `${nf(cur.area, 0)} km² (${nf(cur.area * 0.386102, 0)} mi²)` : "-"],
        [t.currencies, Object.entries(cur.currencies).map(([k, v]) => `${names.cur(k, v.name)} (${k}${v.symbol ? `, ${v.symbol}` : ""})`).join("; ") || "-"],
        [t.languages, Object.entries(cur.languages).map(([k, v]) => names.lang(k, v)).join(", ") || "-"],
        [t.calling, calling(cur)],
        [t.tld, cur.tld.join(", ") || "-"],
        [t.codes, `${cur.cca2} / ${cur.cca3}${cur.ccn3 ? ` / ${cur.ccn3}` : ""}${cur.cioc ? ` / IOC ${cur.cioc}` : ""}`],
        [t.demonym, cur.demonyms?.eng?.m || "-"],
        [t.coords, `${cur.latlng[0].toFixed(2)}, ${cur.latlng[1].toFixed(2)}`],
        [t.status, [cur.independent ? t.independent : t.dependent, cur.unMember ? t.un : "", cur.landlocked ? t.landlocked : ""].filter(Boolean).join(", ")],
        [t.native, Object.values(cur.name.native).map((n) => n.common).filter((v, i, a) => a.indexOf(v) === i).join(", ") || "-"],
      ]
    : [];

  return (
    <div className="space-y-4">
      <div className="panel flex flex-wrap items-end gap-4">
        <Select
          label={t.country}
          value={code}
          onChange={setCode}
          searchable
          containerClassName="w-full sm:w-80"
          options={sorted.map((x) => ({ value: x.cca3, label: names.region(x), description: x.name.common !== names.region(x) ? x.name.common : undefined }))}
        />
      </div>

      {cur && (
        <>
          <div className="panel flex flex-wrap items-center gap-4" aria-live="polite">
            <Flag c={cur} className="h-16 w-24 rounded-md" label={fmt(t.flagOf, { c: names.region(cur) })} />
            <div className="min-w-0 flex-1">
              <h2 className="text-2xl font-semibold text-text-primary">{names.region(cur)}</h2>
              <p className="text-sm text-text-secondary">{cur.name.official}</p>
            </div>
            <CopyButton text={rows.map(([k, v]) => `${k}: ${v}`).join("\n")} c={c} />
          </div>
          <Stats>
            <Stat label={t.capital} value={cur.capital[0] ?? "-"} />
            <Stat label={t.area} value={cur.area > 0 ? `${nf(cur.area, 0)} km²` : "-"} />
            <Stat label={t.calling} value={<span dir="ltr">{calling(cur)}</span>} />
            <Stat label={t.currency} value={Object.keys(cur.currencies).join(", ") || "-"} />
          </Stats>
          <div className="panel p-0">
            <dl className="divide-y divide-border text-sm">
              {rows.map(([k, v]) => (
                <div key={k} className="grid gap-1 px-4 py-2.5 sm:grid-cols-[12rem_1fr]">
                  <dt className="text-text-secondary">{k}</dt>
                  <dd className="min-w-0 text-text-primary [overflow-wrap:anywhere]" dir="auto">
                    {v}
                  </dd>
                </div>
              ))}
              <div className="grid gap-1 px-4 py-2.5 sm:grid-cols-[12rem_1fr]">
                <dt className="text-text-secondary">{t.neighbours}</dt>
                <dd className="flex flex-wrap gap-1.5">
                  {cur.borders.length
                    ? cur.borders.map((b) => {
                        const n = byCode.get(b);
                        return n ? (
                          <Button key={b} size="sm" variant="secondary" onClick={() => setCode(b)}>
                            <Flag c={n} className="h-3.5 w-5" /> {names.region(n)}
                          </Button>
                        ) : null;
                      })
                    : <span className="text-text-primary">{t.none}</span>}
                </dd>
              </div>
            </dl>
          </div>
        </>
      )}

      <div className="panel space-y-3 p-0">
        <div className="flex flex-wrap items-end gap-3 px-4 pt-4">
          <div className="min-w-0 flex-1 basis-56">
            <SearchInput value={q} onChange={setQ} placeholder={t.searchPh} />
          </div>
          <Select size="sm" aria-label={t.region} value={region} onChange={setRegion} containerClassName="w-40" options={[{ value: "all", label: t.allRegions }, ...REGIONS.map((r) => ({ value: r, label: r }))]} />
          <Button
            size="sm"
            variant="secondary"
            onClick={() =>
              download(
                toCsv([[t.country, t.capital, t.region, t.area, t.calling, t.currency, "ISO2", "ISO3"], ...filtered.map((x) => [names.region(x), x.capital.join("; "), x.region, x.area, calling(x), Object.keys(x.currencies).join(" "), x.cca2, x.cca3])]),
                "countries.csv",
                "text/csv;charset=utf-8",
              )
            }
          >
            CSV
          </Button>
        </div>
        <p className="px-4 text-xs text-text-tertiary" aria-live="polite">
          {fmt(t.count, { n: filtered.length })}
        </p>
        <div className="max-h-96 overflow-auto border-t border-border">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-surface-section text-text-secondary">
              <tr>
                <th scope="col" className="px-4 py-2 text-start font-medium">{t.country}</th>
                <th scope="col" className="px-4 py-2 text-start font-medium">{t.capital}</th>
                <th scope="col" className="px-4 py-2 text-end font-medium max-sm:hidden">{t.area}</th>
                <th scope="col" className="px-4 py-2 text-end font-medium">{t.calling}</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((x) => (
                <tr key={x.cca3} className={cn("cursor-pointer border-t border-border hover:bg-surface-section", x.cca3 === code && "bg-brand-primary-light/40")} onClick={() => setCode(x.cca3)}>
                  <td className="px-4 py-1.5">
                    <button type="button" className="text-start text-text-primary focus-visible:underline focus-visible:outline-none" onClick={() => setCode(x.cca3)}>
                      <span className="inline-flex items-center gap-2"><Flag c={x} className="h-3.5 w-5" /> {names.region(x)}</span>
                    </button>
                  </td>
                  <td className="px-4 py-1.5 text-text-secondary">{x.capital[0] ?? "-"}</td>
                  <td className="px-4 py-1.5 text-end tabular-nums text-text-secondary max-sm:hidden" dir="ltr">{x.area > 0 ? nf(x.area, 0) : "-"}</td>
                  <td className="px-4 py-1.5 text-end tabular-nums text-text-secondary" dir="ltr">{calling(x).split(" ")[0]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <p className="text-xs text-text-tertiary">{t.credit}</p>
    </div>
  );
}
