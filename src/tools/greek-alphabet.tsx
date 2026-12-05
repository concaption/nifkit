"use client";
import { useState } from "react";
import { cn } from "@/lib/utils";
import { Segmented, type ToolProps } from "./kit";
import { CopyIcon, DataTable, tableStrings, type Col, type Row } from "./_eng-reference/DataTable";

// [name, upper, lower, variants, transliteration, LaTeX upper, LaTeX lower, LaTeX variants]
const LETTERS: [string, string, string, string, string, string, string, string][] = [
  ["alpha", "Α", "α", "", "a", "A", "\\alpha", ""],
  ["beta", "Β", "β", "ϐ", "b", "B", "\\beta", ""],
  ["gamma", "Γ", "γ", "", "g", "\\Gamma", "\\gamma", ""],
  ["delta", "Δ", "δ", "", "d", "\\Delta", "\\delta", ""],
  ["epsilon", "Ε", "ε", "ϵ", "e", "E", "\\varepsilon", "\\epsilon"],
  ["zeta", "Ζ", "ζ", "", "z", "Z", "\\zeta", ""],
  ["eta", "Η", "η", "", "e", "H", "\\eta", ""],
  ["theta", "Θ", "θ", "ϑ", "th", "\\Theta", "\\theta", "\\vartheta"],
  ["iota", "Ι", "ι", "", "i", "I", "\\iota", ""],
  ["kappa", "Κ", "κ", "ϰ", "k", "K", "\\kappa", "\\varkappa"],
  ["lambda", "Λ", "λ", "", "l", "\\Lambda", "\\lambda", ""],
  ["mu", "Μ", "μ", "", "m", "M", "\\mu", ""],
  ["nu", "Ν", "ν", "", "n", "N", "\\nu", ""],
  ["xi", "Ξ", "ξ", "", "x", "\\Xi", "\\xi", ""],
  ["omicron", "Ο", "ο", "", "o", "O", "o", ""],
  ["pi", "Π", "π", "ϖ", "p", "\\Pi", "\\pi", "\\varpi"],
  ["rho", "Ρ", "ρ", "ϱ", "r", "P", "\\rho", "\\varrho"],
  ["sigma", "Σ", "σ", "ς", "s", "\\Sigma", "\\sigma", "\\varsigma"],
  ["tau", "Τ", "τ", "", "t", "T", "\\tau", ""],
  ["upsilon", "Υ", "υ", "", "u, y", "\\Upsilon", "\\upsilon", ""],
  ["phi", "Φ", "φ", "ϕ", "ph", "\\Phi", "\\varphi", "\\phi"],
  ["chi", "Χ", "χ", "", "ch, kh", "X", "\\chi", ""],
  ["psi", "Ψ", "ψ", "", "ps", "\\Psi", "\\psi", ""],
  ["omega", "Ω", "ω", "", "o", "\\Omega", "\\omega", ""],
];

const cp = (ch: string) => "U+" + ch.codePointAt(0)!.toString(16).toUpperCase().padStart(4, "0");
const entity = (ch: string) => `&#x${ch.codePointAt(0)!.toString(16).toUpperCase()};`;
const named = (n: string, upper: boolean) => `&${upper ? n[0].toUpperCase() + n.slice(1) : n};`;

export default function GreekAlphabet({ t, c }: ToolProps) {
  const [view, setView] = useState<"cards" | "table">("cards");
  const [sel, setSel] = useState(0);
  const [name, upper, lower, variants, translit, lu, ll, lv] = LETTERS[sel];

  const items: { label: string; value: string }[] = [
    { label: t.uppercase, value: upper },
    { label: t.lowercase, value: lower },
    ...[...variants].map((v) => ({ label: t.variant, value: v })),
    { label: `LaTeX (${t.uppercase})`, value: lu },
    { label: `LaTeX (${t.lowercase})`, value: ll },
    ...(lv ? [{ label: `LaTeX (${t.variant})`, value: lv }] : []),
    { label: `HTML (${t.uppercase})`, value: named(name, true) },
    { label: `HTML (${t.lowercase})`, value: named(name, false) },
    { label: `Unicode (${t.uppercase})`, value: cp(upper) },
    { label: `Unicode (${t.lowercase})`, value: cp(lower) },
  ];

  const cols: Col[] = [
    { key: "upper", label: t.uppercase, className: "text-lg" },
    { key: "lower", label: t.lowercase, className: "text-lg", text: (r) => String(r.lower) + (r.variants ? ` ${r.variants}` : "") },
    { key: "name", label: t.name },
    { key: "translit", label: t.translit, ltr: true },
    { key: "latex", label: "LaTeX", ltr: true, className: "font-mono text-xs" },
    { key: "html", label: "HTML", ltr: true, className: "font-mono text-xs" },
    { key: "code", label: "Unicode", ltr: true, className: "font-mono text-xs" },
    { key: "uses", label: t.uses, className: "whitespace-normal min-w-72" },
  ];
  const rows: Row[] = LETTERS.map(([n, u, l, v, tr, lu2, ll2]) => ({
    upper: u,
    lower: l,
    variants: [...v].join(" "),
    name: n,
    translit: tr,
    latex: `${lu2} ${ll2}`,
    html: `${named(n, true)} ${named(n, false)}`,
    code: `${cp(u)} ${cp(l)}`,
    uses: t[`u_${n}`],
  }));

  return (
    <div className="space-y-4">
      <Segmented label={t.view} value={view} onChange={setView} options={[{ value: "cards", label: t.viewCards }, { value: "table", label: t.viewTable }]} />
      {view === "cards" ? (
        <>
          <div className="grid grid-cols-4 gap-2 sm:grid-cols-6 lg:grid-cols-8">
            {LETTERS.map(([n, u, l], i) => (
              <button
                key={n}
                type="button"
                onClick={() => setSel(i)}
                aria-pressed={sel === i}
                className={cn(
                  "flex flex-col items-center rounded-xl border bg-surface-card px-1 py-2 transition-colors hover:border-border-hover focus-visible:shadow-focus focus-visible:outline-none",
                  sel === i ? "border-brand-primary bg-brand-primary-light/40" : "border-border",
                )}
              >
                <span className="text-2xl text-text-primary" lang="el">
                  {u} {l}
                </span>
                <span className="text-xs text-text-secondary">{n}</span>
              </button>
            ))}
          </div>
          <div className="panel space-y-3">
            <div className="flex flex-wrap items-baseline gap-3">
              <span className="text-5xl text-text-primary" lang="el">
                {upper} {lower} {[...variants].join(" ")}
              </span>
              <span className="text-lg font-semibold text-text-primary">{name}</span>
              <span className="text-sm text-text-secondary">
                {t.translit}: <span dir="ltr">{translit}</span>
              </span>
            </div>
            <p className="text-sm text-text-secondary">
              <span className="font-medium text-text-primary">{t.uses}: </span>
              {t[`u_${name}`]}
            </p>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {items.map((it, i) => (
                <div key={i} className="flex items-center justify-between gap-2 rounded-lg border border-border px-3 py-1.5">
                  <span className="text-xs text-text-tertiary">{it.label}</span>
                  <span className="flex items-center gap-1">
                    <span className="font-mono text-sm text-text-primary" dir="ltr">
                      {it.value}
                    </span>
                    <CopyIcon text={it.value} label={`${c.copy} ${it.label}`} />
                  </span>
                </div>
              ))}
            </div>
            <p className="text-xs text-text-tertiary">{entity(lower)} {t.numericEntity}</p>
          </div>
        </>
      ) : (
        <DataTable cols={cols} rows={rows} c={c} s={tableStrings(t)} filename="greek-alphabet" caption={t.viewTable} />
      )}
    </div>
  );
}
