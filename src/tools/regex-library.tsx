"use client";
import { useMemo, useRef, useState } from "react";
import { SearchInput } from "@/components/ui/SearchInput";
import { Badge } from "@/components/ui/Badge";
import { cn } from "@/lib/utils";
import { CopyButton, ErrorText, PaneHeader, Segmented, fmt, type ToolProps } from "./kit";
import { Highlight } from "./_developer/Highlight";
import { PATTERNS, type Pat } from "./_developer/patterns";
import { CopyIcon } from "./_developer/ui";
import { useRegex } from "./_developer/useRegex";

const CATS = ["all", "web", "contact", "numbers", "dates", "ids", "text", "security"] as const;
type Lang = "js" | "python" | "php" | "java" | "csharp" | "go";

function snippet(p: { re: string; flags: string }, lang: Lang) {
  const f = p.flags.replace("g", "");
  switch (lang) {
    case "js":
      return `const re = /${p.re.replace(/\//g, "\\/")}/${p.flags};`;
    case "python": {
      const pf = [f.includes("i") && "re.IGNORECASE", f.includes("m") && "re.MULTILINE", f.includes("s") && "re.DOTALL"].filter(Boolean).join(" | ");
      return `import re\npattern = re.compile(r"${p.re.replace(/"/g, '\\"')}"${pf ? ", " + pf : ""})`;
    }
    case "php":
      return `preg_match_all('/${p.re.replace(/\//g, "\\/").replace(/'/g, "\\'")}/${f.replace(/[^imsux]/g, "")}u', $text, $matches);`;
    case "java": {
      const jf = [f.includes("i") && "Pattern.CASE_INSENSITIVE", f.includes("m") && "Pattern.MULTILINE", f.includes("s") && "Pattern.DOTALL"].filter(Boolean).join(" | ");
      return `Pattern p = Pattern.compile("${p.re.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"${jf ? ", " + jf : ""});`;
    }
    case "csharp": {
      const cf = [f.includes("i") && "RegexOptions.IgnoreCase", f.includes("m") && "RegexOptions.Multiline", f.includes("s") && "RegexOptions.Singleline"].filter(Boolean).join(" | ");
      return `var re = new Regex(@"${p.re.replace(/"/g, '""')}"${cf ? ", " + cf : ""});`;
    }
    case "go": {
      const gf = f.replace(/[^ims]/g, "");
      return `re := regexp.MustCompile(\`${gf ? `(?${gf})` : ""}${p.re}\`)`;
    }
  }
}

export default function RegexLibrary({ t, c }: ToolProps) {
  const [q, setQ] = useState("");
  const [cat, setCat] = useState<(typeof CATS)[number]>("all");
  const [sel, setSel] = useState<Pat>(PATTERNS[0]);
  const [lang, setLang] = useState<Lang>("js");
  const [tests, setTests] = useState<Record<string, string>>({});
  const detail = useRef<HTMLDivElement>(null);

  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    return PATTERNS.filter((p) => (cat === "all" || p.cat === cat) && (!s || `${t[`p_${p.id}`]} ${t[`d_${p.id}`]} ${p.re}`.toLowerCase().includes(s)));
  }, [q, cat, t]);

  const text = tests[sel.id] ?? sel.sample;
  const r = useRegex(sel.re, sel.flags, text);
  const goUnsupported = lang === "go" && /\(\?[=!<]|\\1/.test(sel.re);

  return (
    <div className="space-y-4">
      <div className="panel space-y-3">
        <SearchInput value={q} onChange={setQ} placeholder={t.search} ariaLabel={t.search} />
        <div className="flex flex-wrap gap-1.5">
          {CATS.map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => setCat(k)}
              aria-pressed={cat === k}
              className={cn(
                "min-h-9 rounded-full border px-3 py-1 text-sm transition-colors",
                cat === k ? "border-brand-primary bg-brand-primary-light text-text-primary" : "border-border bg-surface-card text-text-secondary hover:border-border-hover",
              )}
            >
              {t[`cat_${k}`]}
            </button>
          ))}
        </div>
      </div>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <ul className="max-h-72 space-y-1.5 overflow-auto lg:max-h-[40rem]" aria-label={t.patterns}>
          {list.map((p) => (
            <li key={p.id}>
              <button
                type="button"
                onClick={() => {
                  setSel(p);
                  if (window.innerWidth < 1024) detail.current?.scrollIntoView({ behavior: "smooth", block: "start" });
                }}
                aria-current={sel.id === p.id}
                className={cn(
                  "w-full rounded-xl border px-3 py-2.5 text-start transition-colors",
                  sel.id === p.id ? "border-brand-primary bg-brand-primary-light/60" : "border-border bg-surface-card hover:border-border-hover",
                )}
              >
                <div className="text-sm font-medium text-text-primary">{t[`p_${p.id}`]}</div>
                <div className="text-xs text-text-tertiary">{t[`d_${p.id}`]}</div>
              </button>
            </li>
          ))}
          {!list.length && <li className="p-3 text-sm text-text-tertiary">{t.none}</li>}
        </ul>
        <div ref={detail} className="min-w-0 scroll-mt-20 space-y-4">
          <div className="panel space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-base font-semibold text-text-primary">{t[`p_${sel.id}`]}</h3>
              <Badge>{t[`cat_${sel.cat}`]}</Badge>
            </div>
            <p className="text-sm text-text-secondary">{t[`d_${sel.id}`]}</p>
            <div className="flex min-w-0 items-start gap-2 rounded-xl bg-surface-section p-3">
              <code className="min-w-0 flex-1 break-all font-mono text-[13px] text-text-primary" dir="ltr">
                /{sel.re}/{sel.flags}
              </code>
              <CopyIcon text={sel.re} c={c} />
            </div>
            <div className="space-y-2">
              <Segmented
                value={lang}
                onChange={setLang}
                label={t.language}
                options={[
                  { value: "js", label: "JS" },
                  { value: "python", label: "Python" },
                  { value: "php", label: "PHP" },
                  { value: "java", label: "Java" },
                  { value: "csharp", label: "C#" },
                  { value: "go", label: "Go" },
                ]}
              />
              <div className="flex min-w-0 items-start gap-2 rounded-xl border border-border p-3">
                <pre className="min-w-0 flex-1 overflow-auto font-mono text-[13px] text-text-primary" dir="ltr">
                  {snippet(sel, lang)}
                </pre>
                <CopyIcon text={snippet(sel, lang)} c={c} />
              </div>
              {goUnsupported && <p className="text-xs text-semantic-warning">{t.goNote}</p>}
            </div>
          </div>
          <div>
            <PaneHeader label={t.tryIt} htmlFor="rxl-test">
              <CopyButton text={text} c={c} />
            </PaneHeader>
            <textarea id="rxl-test" className="code-field min-h-32" value={text} onChange={(e) => setTests((x) => ({ ...x, [sel.id]: e.target.value }))} spellCheck={false} dir="auto" />
            <ErrorText msg={r.error ?? (r.timedOut ? t.timeout : null)} />
          </div>
          <div>
            <span className="label">{fmt(t.matchCount, { n: r.total })}</span>
            <div className="code-field min-h-24 overflow-auto whitespace-pre-wrap break-words bg-surface-section" dir="auto">
              <Highlight text={text} matches={r.matches} />
            </div>
          </div>
          <p className="text-xs text-text-tertiary">{t.caveat}</p>
        </div>
      </div>
    </div>
  );
}
