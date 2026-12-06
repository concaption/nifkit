// A unit-pair landing page (/<locale>/cm-to-inches/): the family converter preset to the pair, plus content
// computed at build time so the page answers the query on its own: the formula, a table of common values,
// the reverse pair and nearby pairs. Rendered by src/app/[locale]/[tool]/page.tsx for slugs in UNIT_PAIRS.
import Link from "next/link";
import type { Locale } from "@/lib/i18n";
import { toolAreaAttrs, toolMsg, type Messages } from "@/lib/messages";
import { breadcrumbNode, jsonLd, orgNode, pageUrl, websiteNode } from "@/lib/seo";
import { toolBySlug } from "@/lib/tools";
import { convertPair, nearbyPairs, pairIn, presetQuery, reversePair, tableValues, type UnitPair } from "@/lib/unit-pairs";
import { numberFormat, pairText, type PairText } from "@/lib/unit-pair-text";
import { UnitPreset } from "@/lib/unit-preset";
import ToolLoader from "@/tools/ToolLoader";
import ToolIcon from "@/components/ToolIcon";
import { ArrowLeftRight, ArrowRight, ChevronRight, Lock } from "@/components/icons";

const fill = (s: string, v: Record<string, string>) => s.replace(/\{(\w+)\}/g, (m, k) => v[k] ?? m);

/** Link target for a pair in this locale: its page, or the converter preset by query string. */
const pairHref = (locale: string, p: UnitPair) => (pairIn(p, locale) ? `/${locale}/${p.slug}/` : `/${locale}/${p.base}/${presetQuery(p.from, p.to)}`);

export default async function UnitPairPage({ m, locale, pair }: { m: Messages; locale: Locale; pair: UnitPair }) {
  const tx: PairText = await pairText(m, locale, pair);
  const base = toolBySlug(pair.base)!;
  const bm = toolMsg(m, pair.base);
  const toolArea = await toolAreaAttrs(locale, pair.base);
  const n = numberFormat(locale);
  const rev = reversePair(pair);
  const revText = rev ? await pairText(m, locale, rev) : null;
  const nearby = await Promise.all(nearbyPairs(pair, locale).map(async (p) => ({ p, t: await pairText(m, locale, p) })));
  const rows = tableValues(pair).map((v) => [v, convertPair(pair, v)] as const);
  const P = m.pairs;
  const T = tx.templated;
  const familyNote = !T ? null : pair.family === "data" ? P.dataNote : [pair.from, pair.to].some((u) => /US$|^cup$/.test(u)) ? P.usNote : null;

  const ld = jsonLd(
    breadcrumbNode([
      [m.ui.allTools, pageUrl(locale, "")],
      [m.categories[base.category].name, pageUrl(locale, `c/${base.category}/`)],
      [bm.name, pageUrl(locale, `${pair.base}/`)],
      [tx.name, pageUrl(locale, `${pair.slug}/`)],
    ]),
    websiteNode(locale),
    orgNode(),
  );

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: ld }} />
      <nav className="flex flex-wrap items-center gap-1.5 pt-6 text-[13px] text-text-secondary">
        <Link href={`/${locale}/`} prefetch={false} className="hover:text-text-primary">
          {m.ui.allTools}
        </Link>
        <ChevronRight size={14} className="text-text-muted rtl:rotate-180" aria-hidden="true" />
        <Link href={`/${locale}/c/${base.category}/`} prefetch={false} className="hover:text-text-primary">
          {m.categories[base.category].name}
        </Link>
        <ChevronRight size={14} className="text-text-muted rtl:rotate-180" aria-hidden="true" />
        <Link href={`/${locale}/${pair.base}/`} prefetch={false} className="hover:text-text-primary">
          {bm.name}
        </Link>
      </nav>
      <section className="flex items-start gap-4 pb-6 pt-4">
        <ToolIcon slug={pair.base} category={base.category} size="lg" />
        <div className="min-w-0 flex-1">
          <h1 className="text-[24px] font-semibold leading-8 tracking-tight text-text-primary [overflow-wrap:anywhere] sm:text-[28px] sm:leading-9">{tx.name}</h1>
          <p className="mt-1 max-w-2xl text-[15px] leading-6 text-text-secondary">{tx.intro}</p>
        </div>
      </section>

      <div data-tool-panel className="contents" {...toolArea}>
        <UnitPreset from={pair.from} to={pair.to}>
          <ToolLoader slug={pair.base} t={bm.t ?? {}} c={m.common} />
        </UnitPreset>
      </div>
      <a href={`/${locale}/privacy/`} className="mt-4 flex items-center gap-2 text-[12px] text-text-secondary underline-offset-2 hover:text-text-primary hover:underline">
        <Lock size={14} aria-hidden="true" />
        {m.ui.privacyNote}
      </a>

      <section className="mt-10 grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="panel space-y-3" aria-label={T ? P.formula : tx.formula}>
          {T && <h2 className="text-[16px] font-semibold text-text-primary">{P.formula}</h2>}
          <p className="break-words font-mono text-[17px] font-medium text-text-primary" dir="ltr">
            {tx.formula}
          </p>
          {tx.one !== null && (
            <ul className="space-y-1 font-mono text-[14px] text-text-secondary" dir="ltr">
              <li>
                1 {tx.fromSym} = {n(tx.one)} {tx.toSym}
              </li>
              <li>
                1 {tx.toSym} = {n(1 / tx.one)} {tx.fromSym}
              </li>
            </ul>
          )}
          {familyNote && <p className="text-[13px] leading-5 text-text-tertiary">{familyNote}</p>}
        </div>

        <div className="panel">
          <h2 className="mb-3 text-[16px] font-semibold text-text-primary">{T ? fill(P.table, { name: tx.name }) : `${tx.fromSym} → ${tx.toSym}`}</h2>
          <div className="max-h-[28rem] overflow-auto rounded-xl border border-border">
            <table className="w-full text-[14px] tabular-nums">
              <thead className="sticky top-0 bg-surface-section text-start text-xs text-text-secondary">
                <tr>
                  <th scope="col" className="px-3 py-2 text-start font-medium">
                    {tx.fromName} ({tx.fromSym})
                  </th>
                  <th scope="col" className="px-3 py-2 text-start font-medium">
                    {tx.toName} ({tx.toSym})
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {rows.map(([v, r]) => (
                  <tr key={v}>
                    <td className="px-3 py-1.5 text-text-secondary" dir="ltr">
                      {n(v)} {tx.fromSym}
                    </td>
                    <td className="px-3 py-1.5 font-medium text-text-primary" dir="ltr">
                      {n(r)} {tx.toSym}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="pt-10">
        <h2 className="mb-3 text-base font-semibold text-text-primary">{T ? P.more : m.ui.related}</h2>
        <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {rev && revText && (
            <li>
              <a href={pairHref(locale, rev)} className="flex items-center gap-3 rounded-xl border border-brand-primary/40 bg-surface-card p-3 shadow-xs transition-colors hover:border-brand-primary focus-visible:shadow-focus focus-visible:outline-none">
                <ArrowLeftRight size={16} className="shrink-0 text-brand-primary" aria-hidden="true" />
                <span className="min-w-0">
                  {T && <span className="block text-[12px] text-text-tertiary">{P.reverse}</span>}
                  <span className="block truncate text-[14px] font-medium text-text-primary">{revText.name}</span>
                </span>
              </a>
            </li>
          )}
          {nearby.map(({ p, t }) => (
            <li key={p.slug}>
              <a href={pairHref(locale, p)} className="flex items-center gap-3 rounded-xl border border-border bg-surface-card p-3 shadow-xs transition-colors hover:border-border-hover focus-visible:shadow-focus focus-visible:outline-none">
                <ArrowRight size={16} className="shrink-0 text-text-muted rtl:rotate-180" aria-hidden="true" />
                <span className="min-w-0 truncate text-[14px] font-medium text-text-primary">{t.name}</span>
              </a>
            </li>
          ))}
          <li>
            <a href={`/${locale}/${pair.base}/`} className="flex items-center gap-3 rounded-xl border border-border bg-surface-card p-3 shadow-xs transition-colors hover:border-border-hover focus-visible:shadow-focus focus-visible:outline-none">
              <ToolIcon slug={pair.base} category={base.category} size="sm" />
              <span className="min-w-0 truncate text-[14px] font-medium text-text-primary">{T ? fill(P.openTool, { tool: bm.name }) : bm.name}</span>
            </a>
          </li>
        </ul>
      </section>
    </>
  );
}
