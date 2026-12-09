"use client";
// Settings > Start: which page Nifkit opens to (the root URL) and what the New Tab extension shows.
// The values are read by the inline script in src/app/(root)/page.tsx.
import { useEffect, useState, type ReactNode } from "react";
import { Check, Copy, Download, ExternalLink } from "@/components/icons";
import { SITE } from "@/lib/site";
import { Select } from "@/components/ui/Select";
import { Button, buttonClass } from "@/components/ui/Button";
import { loadIndex } from "@/lib/palette";
import { TARGETS, setStart, useStart, type StartPrefs, type Target } from "@/lib/start";

type Ui = Record<string, string>;
type RowProps = { id: string; title: string; desc: ReactNode; children: ReactNode };

export const EXTENSION_ZIP = "/downloads/nifkit-new-tab.zip";
const SITE_URL = "https://nifkit.com/";

function TargetPicker({ ui, locale, which, Row }: { ui: Ui; locale: string; which: "open" | "newtab"; Row: (p: RowProps) => ReactNode }) {
  const prefs = useStart();
  const [tools, setTools] = useState<{ value: string; label: string }[] | null>(null);
  const toolKey = which === "open" ? "openTool" : "newtabTool";
  const value = prefs[which];
  const tool = prefs[toolKey];
  useEffect(() => {
    if (value !== "tool" || tools) return;
    loadIndex(locale)
      .then((ix) => setTools(ix.tools.map(([slug, , name]) => ({ value: slug, label: name })).sort((a, b) => a.label.localeCompare(b.label, locale))))
      .catch(() => {});
  }, [value, tools, locale]);
  const label = which === "open" ? ui.startOpenTo : ui.startNewTab;
  return (
    <Row id={`s-start-${which}`} title={label} desc={which === "open" ? ui.startOpenToDesc : ui.startNewTabDesc}>
      <div className="flex w-full flex-col gap-2 sm:w-[220px]">
        <Select
          size="sm"
          className="w-full"
          containerClassName="block w-full"
          value={value}
          aria-label={label}
          options={TARGETS.map((t) => ({ value: t, label: ui[`startT_${t}`] ?? t }))}
          onChange={(v) => setStart({ [which]: v as Target } as Partial<StartPrefs>)}
        />
        {value === "tool" && (
          <Select
            size="sm"
            className="w-full"
            containerClassName="block w-full"
            searchable
            value={tool}
            placeholder={ui.startPickTool}
            searchPlaceholder={ui.cmdSearch}
            aria-label={ui.startPickTool}
            options={tools ?? (tool ? [{ value: tool, label: tool }] : [])}
            onChange={(v) => setStart({ [toolKey]: v } as Partial<StartPrefs>)}
          />
        )}
      </div>
    </Row>
  );
}

export default function StartSettings({ ui, locale, Row }: { ui: Ui; locale: string; Row: (p: RowProps) => ReactNode }) {
  const [copied, setCopied] = useState(false);
  return (
    <>
      <TargetPicker ui={ui} locale={locale} which="open" Row={Row} />
      <TargetPicker ui={ui} locale={locale} which="newtab" Row={Row} />
      <Row
        id="s-start-help"
        title={ui.startHelpTitle}
        desc={
          <>
            {ui.startHelpDesc}
            <span className="mt-2 block font-medium text-text-primary">{ui.startExtTitle}</span>
            <span className="mt-1 block">{ui.startExtStoreDesc}</span>
            <span className="mt-2 block font-medium text-text-primary">{ui.startExtManualTitle}</span>
            <span className="mt-1 block">1. {ui.startExtStep1}</span>
            <span className="block">
              2. {ui.startExtStep2.split("chrome://extensions")[0]}
              <code dir="ltr" className="rounded-sm bg-surface-section px-1 text-xs">chrome://extensions</code>
              {ui.startExtStep2.split("chrome://extensions")[1]}
            </span>
            <span className="block">3. {ui.startExtStep3}</span>
            <span className="mt-2 block font-medium text-text-primary">{ui.startNoExtTitle}</span>
            <span className="mt-1 block">{ui.startNoExtDesc}</span>
          </>
        }
      >
        <a
          href={SITE.chromeExtension}
          target="_blank"
          rel="noopener noreferrer"
          className={buttonClass({ variant: "primary", size: "sm", className: "gap-1.5" })}
        >
          <ExternalLink size={14} aria-hidden="true" />
          {ui.startAddToChrome}
        </a>
        <a
          href={EXTENSION_ZIP}
          download
          className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-surface-card px-3 py-1.5 text-sm text-text-primary shadow-xs transition-colors hover:border-border-hover focus-visible:shadow-focus focus-visible:outline-none touch:min-h-10"
        >
          <Download size={14} aria-hidden="true" />
          {ui.startDownloadExt}
        </a>
        <Button
          variant="secondary"
          size="sm"
          className="gap-1.5"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(SITE_URL);
              setCopied(true);
              setTimeout(() => setCopied(false), 1600);
            } catch {}
          }}
        >
          {copied ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
          {copied ? ui.linkCopied : <span dir="ltr">nifkit.com</span>}
        </Button>
      </Row>
    </>
  );
}
