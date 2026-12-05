"use client";
import { useDeferredValue, useMemo, useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Check, Controls, Panel, type ToolProps } from "./kit";
import { validateJsonLd, type Issue } from "./_web-dev-3/schema";
import { TextInput } from "./_text/TextInput";
import { MiniStats } from "./_text/MiniStats";

const SAMPLE = `<script type="application/ld+json">
{
  "@context": "https://schema.org",
  "@type": "Product",
  "name": "Ceramic Pour-Over Dripper",
  "image": "/images/dripper.jpg",
  "offers": {
    "@type": "Offer",
    "price": "$29.00",
    "priceCurrency": "usd",
    "availability": "InStock"
  },
  "aggregateRating": {
    "@type": "AggregateRating",
    "ratingValue": "4.7"
  }
}
</script>
<script type="application/ld+json">
{
  "@context": "https://schema.org",
  "@type": "BreadcrumbList",
  "itemListElement": [
    { "@type": "ListItem", "position": 1, "name": "Home", "item": "https://example.com/" },
    { "@type": "ListItem", "position": 3, "name": "Shop" }
  ]
}
</script>`;

const LV: Record<Issue["level"], "error" | "warning" | "info"> = { error: "error", warning: "warning", info: "info" };

export default function StructuredDataValidator({ t, c }: ToolProps) {
  const [s, setS] = useState(SAMPLE);
  const [showInfo, setShowInfo] = useState(true);
  const [showWarn, setShowWarn] = useState(true);
  const text = useDeferredValue(s);
  const r = useMemo(() => (text.trim() ? validateJsonLd(text) : null), [text]);
  const count = (l: Issue["level"]) => r?.issues.filter((i) => i.level === l).length ?? 0;
  const shown = (r?.issues ?? []).filter((i) => (i.level === "info" ? showInfo : i.level === "warning" ? showWarn : true));
  const errors = count("error");
  return (
    <div className="space-y-4">
      <Controls>
        <Check label={t.showWarnings} v={showWarn} set={setShowWarn} />
        <Check label={t.showInfo} v={showInfo} set={setShowInfo} />
        <p className="max-w-lg text-sm text-text-secondary">{t.about}</p>
      </Controls>
      {r && (
        <MiniStats
          items={[
            [t.items, (r.items.length).toLocaleString()],
            [t.errors, errors.toLocaleString()],
            [t.warnings, count("warning").toLocaleString()],
            [t.result, errors ? t.fails : t.passes],
          ]}
        />
      )}
      <div className="grid gap-4 lg:grid-cols-2">
        <TextInput value={s} set={setS} c={c} label={t.input} openLabel={t.openFile} accept=".json,.jsonld,.html,.htm,.txt,application/ld+json,text/*" example={SAMPLE} exampleLabel={t.example} placeholder={t.placeholder} mono className="min-h-80" />
        <Panel className="min-w-0">
          <h2 className="mb-2 text-sm font-medium text-text-primary">{t.found}</h2>
          {r && r.items.length > 0 && (
            <div dir="ltr" className="mb-3 flex flex-wrap gap-1.5">
              {r.items.map((it, i) => (
                <Badge key={i} variant="brand" title={it.path}>
                  {it.types.join(", ")}
                </Badge>
              ))}
            </div>
          )}
          {!r && <p className="text-sm text-text-tertiary">{t.empty}</p>}
          {r && !shown.length && <p className="text-sm text-semantic-success">{t.allGood}</p>}
          <ul className="max-h-[32rem] space-y-2 overflow-auto" aria-live="polite">
            {shown.map((x, i) => (
              <li key={i} className="rounded-xl border border-border p-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant={LV[x.level]}>{t[x.level]}</Badge>
                  {x.path && (
                    <code dir="ltr" className="break-all font-mono text-xs text-text-tertiary">
                      {x.path}
                    </code>
                  )}
                </div>
                <p className="mt-1 text-sm text-text-primary">{x.msg === "noInput" ? t.empty : x.msg}</p>
              </li>
            ))}
          </ul>
        </Panel>
      </div>
      <p className="text-xs text-text-tertiary">{t.note}</p>
    </div>
  );
}
