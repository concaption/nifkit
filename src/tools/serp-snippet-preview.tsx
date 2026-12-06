"use client";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Monitor, Smartphone } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { cn } from "@/lib/utils";
import { Check, Controls, Field, MoreOptions, Output, ProgressBar, fmt, useUrlState, type ToolProps } from "./kit";
import { SERP_FONT, SERP_LIMITS, boldParts, headFromHtml, textWidth, truncatePx, urlParts, wrapPx, type Device } from "./_tk-seo/serp";

const SAMPLE = {
  title: "Cold Email Deliverability Guide: 14 Fixes That Get You Out of Spam in 2026",
  url: "https://www.northwind.dev/blog/cold-email-deliverability",
  desc: "Warm up new mailboxes, set SPF, DKIM and DMARC, keep bounce rates under 2% and write plain-text emails that land in the primary inbox. A step-by-step deliverability checklist with real numbers from 40 campaigns.",
  kw: "deliverability",
};

/** Colours of Google's own result page (content, not Nifkit chrome). */
const G = {
  light: { bg: "bg-white", title: "text-[#1a0dab]", text: "text-[#4d5156]", name: "text-[#202124]", fav: "bg-[#f1f3f4] text-[#4d5156] border-[#dadce0]" },
  dark: { bg: "bg-[#1f1f1f]", title: "text-[#99c3ff]", text: "text-[#bfbfbf]", name: "text-[#dadce0]", fav: "bg-[#303134] text-[#bdc1c6] border-[#5f6368]" },
};

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export default function SerpSnippetPreview({ t, c }: ToolProps) {
  const [title, setTitle] = useState(SAMPLE.title);
  const [url, setUrl] = useState(SAMPLE.url);
  const [desc, setDesc] = useState(SAMPLE.desc);
  const [kw, setKw] = useState(SAMPLE.kw);
  const [site, setSite] = useState("");
  const [date, setDate] = useState("");
  const [dark, setDark] = useState(false);
  const [html, setHtml] = useState("");
  const [importMsg, setImportMsg] = useState("");
  // Widths need a canvas, which only exists in the browser: measure after mount.
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  useUrlState({
    title: { value: title, set: setTitle, default: SAMPLE.title, maxLen: 300 },
    url: { value: url, set: setUrl, default: SAMPLE.url, maxLen: 500 },
    desc: { value: desc, set: setDesc, default: SAMPLE.desc, maxLen: 600 },
    kw: { value: kw, set: setKw, default: SAMPLE.kw, maxLen: 100 },
  });

  const m = useMemo(() => {
    if (!ready) return null;
    const L = SERP_LIMITS;
    return {
      titleW: textWidth(title.trim(), L.desktop.titlePx),
      descW: textWidth(desc.trim(), L.desktop.descPx),
      desktop: {
        title: wrapPx(title, L.desktop.titlePx, L.desktop.titleWidth, L.desktop.titleLines),
        desc: truncatePx((date ? date + " - " : "") + desc, L.desktop.descPx, L.desktop.descWidth),
      },
      mobile: {
        title: wrapPx(title, L.mobile.titlePx, L.mobile.titleWidth, L.mobile.titleLines),
        desc: truncatePx((date ? date + " - " : "") + desc, L.mobile.descPx, L.mobile.descWidth),
      },
    };
  }, [ready, title, desc, date]);

  const parts = urlParts(url);
  const name = site.trim() || parts.host;
  const kws = kw.split(",");
  const tags = `<title>${esc(title.trim())}</title>\n<meta name="description" content="${esc(desc.trim())}">${url.trim() ? `\n<link rel="canonical" href="${esc(url.trim())}">` : ""}`;

  function importHtml() {
    const h = headFromHtml(html);
    if (!h.title && !h.description) return setImportMsg(t.importNone);
    if (h.title) setTitle(h.title);
    if (h.description) setDesc(h.description);
    if (h.url) setUrl(h.url);
    if (h.siteName) setSite(h.siteName);
    setImportMsg(t.imported);
  }

  const meter = (label: string, w: number, max: number, chars: number) => (
    <ProgressBar
      size="sm"
      limit
      value={Math.round(w)}
      max={max}
      label={label}
      tone={w > max ? "error" : w > max * 0.9 ? "warning" : "success"}
      valueLabel={fmt(t.meter, { w: Math.round(w), max, n: chars })}
    />
  );

  const preview = (device: Device): ReactNode => {
    const g = dark ? G.dark : G.light;
    const r = m?.[device];
    const mobile = device === "mobile";
    return (
      <div className={cn("rounded-xl border border-border p-4", g.bg, mobile ? "max-w-[392px]" : "max-w-[652px]")} style={{ fontFamily: SERP_FONT }} lang="en">
        <div className="flex items-center gap-3">
          <span className={cn("grid h-[28px] w-[28px] shrink-0 place-items-center rounded-full border text-[12px] font-semibold", g.fav)} aria-hidden="true">
            {name.slice(0, 1).toUpperCase()}
          </span>
          <div className="min-w-0 leading-5">
            <div className={cn("truncate text-[14px]", g.name)}>{name}</div>
            <div className={cn("truncate text-[12px]", g.text)} dir="ltr">
              {parts.crumbs}
            </div>
          </div>
        </div>
        <div className={cn("mt-1 text-[20px] leading-[26px]", g.title)} style={{ width: mobile ? SERP_LIMITS.mobile.titleWidth : undefined, maxWidth: "100%" }}>
          {r ? r.title.lines.map((l, i) => <div key={i} className="whitespace-nowrap">{l}</div>) : title}
        </div>
        <div className={cn("mt-1 text-[14px] leading-[22px]", g.text)}>
          {boldParts(r ? r.desc.text : desc, kws).map((p, i) => (p.b ? <b key={i} className="font-bold">{p.s}</b> : <span key={i}>{p.s}</span>))}
        </div>
      </div>
    );
  };

  const status = (cut: boolean | undefined) => (cut ? <span className="text-semantic-warning">{t.truncated}</span> : <span className="text-semantic-success">{t.fits}</span>);

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
        <div className="space-y-4">
          <Controls className="flex-col items-stretch">
            <div className="w-full space-y-2">
              <Input label={t.title} value={title} onChange={(e) => setTitle(e.target.value)} dir="auto" />
              {m && meter(t.titleWidth, m.titleW, SERP_LIMITS.desktop.titleWidth, Array.from(title.trim()).length)}
            </div>
            <div className="w-full">
              <Input label={t.url} value={url} onChange={(e) => setUrl(e.target.value)} dir="ltr" spellCheck={false} placeholder="https://example.com/page" />
            </div>
            <div className="w-full space-y-2">
              <Field label={t.description} htmlFor="serp-desc">
                <textarea id="serp-desc" className="field min-h-24 resize-y [field-sizing:content]" rows={3} value={desc} onChange={(e) => setDesc(e.target.value)} dir="auto" />
              </Field>
              {m && meter(t.descWidth, m.descW, SERP_LIMITS.desktop.descWidth, Array.from(desc.trim()).length)}
            </div>
            <div className="w-full">
              <Input label={t.keywords} value={kw} onChange={(e) => setKw(e.target.value)} dir="auto" placeholder={t.keywordsPh} />
              <p className="mt-1 text-xs text-text-tertiary">{t.keywordsHint}</p>
            </div>
          </Controls>
          <MoreOptions c={c}>
            <div className="space-y-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <Input label={t.siteName} value={site} onChange={(e) => setSite(e.target.value)} placeholder={parts.host} dir="auto" />
                <Input label={t.date} value={date} onChange={(e) => setDate(e.target.value)} placeholder="Dec 6, 2026" dir="auto" />
              </div>
              <Check label={t.dark} v={dark} set={setDark} />
              <Field label={t.importHtml} htmlFor="serp-html" hint={t.importHint}>
                <textarea id="serp-html" className="code-field" rows={3} value={html} onChange={(e) => setHtml(e.target.value)} placeholder="<head>...</head>" dir="ltr" spellCheck={false} />
              </Field>
              <div className="flex flex-wrap items-center gap-3">
                <Button type="button" size="sm" variant="secondary" disabled={!html.trim()} onClick={importHtml}>
                  {t.import}
                </Button>
                <span className="text-sm text-text-secondary" aria-live="polite">
                  {importMsg}
                </span>
              </div>
            </div>
          </MoreOptions>
        </div>

        <div className="min-w-0 space-y-4" aria-live="polite">
          <section className="space-y-2">
            <h2 className="flex flex-wrap items-center gap-2 text-sm font-medium text-text-primary">
              <Monitor size={16} aria-hidden="true" />
              {t.desktop}
              <span className="text-xs font-normal">
                {t.titleShort} {status(m?.desktop.title.truncated)} · {t.descShort} {status(m?.desktop.desc.truncated)}
              </span>
            </h2>
            <div className="overflow-x-auto">{preview("desktop")}</div>
          </section>
          <section className="space-y-2">
            <h2 className="flex flex-wrap items-center gap-2 text-sm font-medium text-text-primary">
              <Smartphone size={16} aria-hidden="true" />
              {t.mobile}
              <span className="text-xs font-normal">
                {t.titleShort} {status(m?.mobile.title.truncated)} · {t.descShort} {status(m?.mobile.desc.truncated)}
              </span>
            </h2>
            <div className="overflow-x-auto">{preview("mobile")}</div>
          </section>
          <Output value={tags} c={c} label={t.tags} filename="head-tags.html" rows={4} />
          <p className="text-xs text-text-tertiary">{fmt(t.limitsNote, { dt: SERP_LIMITS.desktop.titleWidth, dd: SERP_LIMITS.desktop.descWidth, md: SERP_LIMITS.mobile.descWidth })}</p>
        </div>
      </div>
    </div>
  );
}
