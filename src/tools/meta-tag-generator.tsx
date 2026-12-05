"use client";
import { useEffect, useMemo, useState } from "react";
import { cn } from "@/lib/utils";
import { Check, fmt, type ToolProps } from "./kit";
import { Area, CodeOut, GenLayout, Grid, Pick, Rows, Section, Txt } from "./_devops/ui";

type Alt = { lang: string; url: string };
type S = {
  title: string;
  desc: string;
  url: string;
  lang: string;
  author: string;
  keywords: string;
  index: boolean;
  follow: boolean;
  snippet: string;
  imagePreview: string;
  theme: string;
  favicon: string;
  apple: string;
  manifest: string;
  og: boolean;
  alts: Alt[];
  verify: string;
};

const START: S = {
  title: "Acme Analytics - Simple, privacy-friendly website stats",
  desc: "See who visits your site without cookies or tracking banners. Set up in two minutes, free for small sites.",
  url: "https://acme.example/",
  lang: "en",
  author: "",
  keywords: "",
  index: true,
  follow: true,
  snippet: "",
  imagePreview: "large",
  theme: "#2563eb",
  favicon: "/favicon.ico",
  apple: "/apple-touch-icon.png",
  manifest: "",
  og: true,
  alts: [],
  verify: "",
};

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function usePixelWidth(text: string, font: string) {
  const [w, setW] = useState(0);
  useEffect(() => {
    const ctx = document.createElement("canvas").getContext("2d");
    if (!ctx) return;
    ctx.font = font;
    setW(Math.round(ctx.measureText(text).width));
  }, [text, font]);
  return w;
}

function gen(s: S) {
  const l: string[] = ['<meta charset="utf-8">', '<meta name="viewport" content="width=device-width, initial-scale=1">'];
  if (s.title.trim()) l.push(`<title>${esc(s.title.trim())}</title>`);
  if (s.desc.trim()) l.push(`<meta name="description" content="${esc(s.desc.trim())}">`);
  if (s.url.trim()) l.push(`<link rel="canonical" href="${esc(s.url.trim())}">`);
  const robots = [s.index ? "index" : "noindex", s.follow ? "follow" : "nofollow"];
  if (s.snippet.trim()) robots.push(`max-snippet:${s.snippet.trim()}`);
  if (s.imagePreview) robots.push(`max-image-preview:${s.imagePreview}`);
  if (!(s.index && s.follow && !s.snippet.trim() && !s.imagePreview)) l.push(`<meta name="robots" content="${robots.join(", ")}">`);
  if (s.author.trim()) l.push(`<meta name="author" content="${esc(s.author.trim())}">`);
  if (s.keywords.trim()) l.push(`<meta name="keywords" content="${esc(s.keywords.trim())}">`);
  if (s.theme.trim()) l.push(`<meta name="theme-color" content="${esc(s.theme.trim())}">`);
  if (s.favicon.trim()) l.push(`<link rel="icon" href="${esc(s.favicon.trim())}"${s.favicon.endsWith(".svg") ? ' type="image/svg+xml"' : ""}>`);
  if (s.apple.trim()) l.push(`<link rel="apple-touch-icon" href="${esc(s.apple.trim())}">`);
  if (s.manifest.trim()) l.push(`<link rel="manifest" href="${esc(s.manifest.trim())}">`);
  const alts = s.alts.filter((a) => a.lang.trim() && a.url.trim());
  if (alts.length) {
    if (s.url.trim() && s.lang.trim() && !alts.some((a) => a.lang.trim() === s.lang.trim())) l.push(`<link rel="alternate" hreflang="${esc(s.lang.trim())}" href="${esc(s.url.trim())}">`);
    for (const a of alts) l.push(`<link rel="alternate" hreflang="${esc(a.lang.trim())}" href="${esc(a.url.trim())}">`);
  }
  if (s.verify.trim()) l.push(`<meta name="google-site-verification" content="${esc(s.verify.trim())}">`);
  if (s.og) {
    l.push(`<meta property="og:type" content="website">`);
    if (s.title.trim()) l.push(`<meta property="og:title" content="${esc(s.title.trim())}">`);
    if (s.desc.trim()) l.push(`<meta property="og:description" content="${esc(s.desc.trim())}">`);
    if (s.url.trim()) l.push(`<meta property="og:url" content="${esc(s.url.trim())}">`);
  }
  return (s.lang.trim() ? `<!-- Put lang on the html tag: <html lang="${esc(s.lang.trim())}"> -->\n` : "") + l.join("\n") + "\n";
}

function Count({ n, min, max, label }: { n: number; min: number; max: number; label: string }) {
  return <span className={cn("text-xs", n === 0 ? "text-text-tertiary" : n < min || n > max ? "text-semantic-warning" : "text-semantic-success")}>{label}</span>;
}

export default function MetaTagGenerator({ t, c }: ToolProps) {
  const [s, setS] = useState<S>(START);
  const up = (p: Partial<S>) => setS((x) => ({ ...x, ...p }));
  const html = useMemo(() => gen(s), [s]);
  const titlePx = usePixelWidth(s.title, "20px Arial");
  const warn: string[] = [];
  if (!s.title.trim()) warn.push(t.w_title);
  if (!s.desc.trim()) warn.push(t.w_desc);
  if (s.url.trim() && !/^https?:\/\//.test(s.url.trim())) warn.push(t.w_url);
  if (!s.index) warn.push(t.w_noindex);
  let host = "example.com";
  let crumbs = "";
  try {
    const u = new URL(s.url);
    host = u.host;
    crumbs = u.pathname.split("/").filter(Boolean).join(" > ");
  } catch {}
  const shownTitle = titlePx > 600 ? s.title.slice(0, Math.floor((s.title.length * 580) / titlePx)) + "..." : s.title;
  const shownDesc = s.desc.length > 158 ? s.desc.slice(0, 155).replace(/\s+\S*$/, "") + " ..." : s.desc;

  return (
    <GenLayout
      form={
        <>
          <Section title={t.basics}>
            <div>
              <Txt label={t.title} value={s.title} set={(v) => up({ title: v })} mono={false} />
              <div className="mt-1 flex justify-between gap-2">
                <Count n={s.title.length} min={30} max={60} label={fmt(t.chars, { n: s.title.length, max: 60 })} />
                <Count n={titlePx} min={200} max={600} label={fmt(t.pixels, { n: titlePx })} />
              </div>
            </div>
            <div>
              <Area label={t.desc} value={s.desc} set={(v) => up({ desc: v })} rows={3} mono={false} />
              <div className="mt-1">
                <Count n={s.desc.length} min={70} max={160} label={fmt(t.chars, { n: s.desc.length, max: 160 })} />
              </div>
            </div>
            <Grid>
              <Txt label={t.url} value={s.url} set={(v) => up({ url: v })} placeholder="https://example.com/page" />
              <Txt label={t.lang} value={s.lang} set={(v) => up({ lang: v })} placeholder="en" />
              <Txt label={t.author} value={s.author} set={(v) => up({ author: v })} mono={false} />
              <Txt label={t.keywords} value={s.keywords} set={(v) => up({ keywords: v })} mono={false} hint={t.keywordsHint} />
            </Grid>
          </Section>
          <Section title={t.robots}>
            <div className="flex flex-wrap gap-x-5">
              <Check label={t.index} v={s.index} set={(b) => up({ index: b })} />
              <Check label={t.follow} v={s.follow} set={(b) => up({ follow: b })} />
            </div>
            <Grid>
              <Txt label={t.snippet} value={s.snippet} set={(v) => up({ snippet: v.replace(/[^\d-]/g, "") })} placeholder="-1" hint={t.snippetHint} />
              <Pick label={t.imagePreview} value={s.imagePreview} set={(v) => up({ imagePreview: v })} options={[{ value: "", label: t.defaultOpt }, { value: "large", label: "large" }, { value: "standard", label: "standard" }, { value: "none", label: "none" }]} />
              <Txt label={t.verify} value={s.verify} set={(v) => up({ verify: v })} />
            </Grid>
          </Section>
          <Section title={t.icons}>
            <Grid>
              <Txt label={t.favicon} value={s.favicon} set={(v) => up({ favicon: v })} />
              <Txt label={t.apple} value={s.apple} set={(v) => up({ apple: v })} />
              <Txt label={t.manifest} value={s.manifest} set={(v) => up({ manifest: v })} placeholder="/site.webmanifest" />
              <div className="flex items-end gap-2">
                <Txt label={t.theme} value={s.theme} set={(v) => up({ theme: v })} className="flex-1" />
                <input type="color" aria-label={t.theme} className="color-input" value={/^#[0-9a-f]{6}$/i.test(s.theme) ? s.theme : "#000000"} onChange={(e) => up({ theme: e.target.value })} />
              </div>
            </Grid>
          </Section>
          <Section title={t.alternates}>
            <Rows
              items={s.alts}
              set={(alts) => up({ alts })}
              make={() => ({ lang: "", url: "" })}
              addLabel={t.addAlt}
              c={c}
              render={(a, u) => (
                <Grid>
                  <Txt label={t.altLang} value={a.lang} set={(lang) => u({ lang })} placeholder="de or x-default" />
                  <Txt label={t.altUrl} value={a.url} set={(url) => u({ url })} placeholder="https://example.com/de/" />
                </Grid>
              )}
            />
            <Check label={t.og} v={s.og} set={(b) => up({ og: b })} />
          </Section>
        </>
      }
      code={
        <>
          <div className="panel">
            <span className="label">{t.preview}</span>
            <div className="rounded-xl border border-border bg-surface-card p-4" dir="ltr">
              <p className="truncate text-xs text-text-secondary">
                {host}
                {crumbs && <span className="text-text-tertiary"> &rsaquo; {crumbs}</span>}
              </p>
              <p className="mt-1 text-lg leading-6 text-brand-primary">{shownTitle || t.title}</p>
              <p className="mt-1 text-sm text-text-secondary">{shownDesc || t.desc}</p>
            </div>
            <p className="mt-2 text-xs text-text-tertiary">{t.previewNote}</p>
          </div>
          <CodeOut value={html} c={c} label="HTML <head>" filename="meta-tags.html" rows={16} warnings={warn} />
        </>
      }
    />
  );
}
