"use client";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AlertCircle, CheckCircle, Discord, Facebook, ImageOff, Linkedin, Search, Slack, Upload, Whatsapp, XCircle, XLogo } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { cn } from "@/lib/utils";
import { ColorField, CopyButton, ErrorText, Field, PaneHeader, fmt, type ToolProps } from "./kit";
import { LSeg, fileImage } from "./_creator/ui";
import { SANS, canvas, gradient, wrap } from "./_creator/draw";

type Meta = { url: string; title: string; description: string; siteName: string; image: string; card: string; themeColor: string; type: string; ogTitle: boolean; ogDesc: boolean; ogImage: boolean; ogUrl: boolean; twCard: boolean; canonical: boolean; twitterSite: string };
type Img = { src: string; w: number; h: number; from: string };

function parseHtml(html: string): Meta {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const m = (sel: string) => doc.querySelector<HTMLMetaElement>(sel)?.content?.trim() ?? "";
  const og = (p: string) => m(`meta[property="og:${p}"]`) || m(`meta[name="og:${p}"]`);
  const tw = (p: string) => m(`meta[name="twitter:${p}"]`) || m(`meta[property="twitter:${p}"]`);
  const canonical = doc.querySelector<HTMLLinkElement>('link[rel="canonical"]')?.getAttribute("href") ?? "";
  return {
    url: og("url") || canonical,
    title: og("title") || tw("title") || doc.querySelector("title")?.textContent?.trim() || "",
    description: og("description") || tw("description") || m('meta[name="description"]'),
    siteName: og("site_name"),
    image: og("image") || og("image:url") || tw("image"),
    card: tw("card"),
    themeColor: m('meta[name="theme-color"]'),
    type: og("type"),
    ogTitle: !!og("title"),
    ogDesc: !!og("description"),
    ogImage: !!(og("image") || og("image:url")),
    ogUrl: !!og("url"),
    twCard: !!tw("card"),
    canonical: !!canonical,
    twitterSite: tw("site"),
  };
}

function host(u: string) {
  try {
    return new URL(u).hostname.replace(/^www\./, "");
  } catch {
    return u.replace(/^https?:\/\//, "").split("/")[0] || "example.com";
  }
}
function crumbs(u: string) {
  try {
    const x = new URL(u);
    return [x.origin, ...x.pathname.split("/").filter(Boolean)].join(" › ");
  } catch {
    return u;
  }
}
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** A generated sample share image, so the previews look real on first load. */
function sampleImage(title: string) {
  const { cv, ctx } = canvas(1200, 630);
  ctx.fillStyle = gradient(ctx, 1200, 630, "#0f172a", "#312e81", 130);
  ctx.fillRect(0, 0, 1200, 630);
  ctx.fillStyle = "#818cf8";
  ctx.fillRect(80, 90, 90, 10);
  ctx.fillStyle = "#ffffff";
  ctx.font = `800 64px ${SANS}`;
  ctx.textBaseline = "top";
  wrap(ctx, title, 1000)
    .slice(0, 3)
    .forEach((l, i) => ctx.fillText(l, 80, 140 + i * 78));
  ctx.fillStyle = "#c7d2fe";
  ctx.font = `600 30px ${SANS}`;
  ctx.fillText("northwind.dev", 80, 520);
  return { src: cv.toDataURL("image/png"), w: 1200, h: 630, from: "sample" };
}

const SAMPLE_HTML = `<!doctype html>
<html lang="en">
<head>
  <title>How we cut CI time from 4 minutes to 38 seconds | Northwind Engineering Blog</title>
  <meta name="description" content="No new bundler. We found the slow parts of our pipeline, stopped type-checking twice and cached what mattered.">
  <meta property="og:title" content="How we cut CI time from 4 minutes to 38 seconds">
  <meta property="og:image" content="/og/faster-ci.png">
  <meta name="twitter:card" content="summary">
</head>
<body></body>
</html>`;

/**
 * Colours and shapes of the third-party share cards (X, LinkedIn, Facebook, Slack, Discord, WhatsApp, Google). These are
 * previews of other sites' UIs, so they are content, not Nifkit chrome: they keep each platform's own hexes and
 * radii and do not follow the theme or style tokens.
 */
const MOCK = {
  noImage: "bg-[#e5e7eb] text-[#6b7280]",
  x: { card: "rounded-2xl border border-[#cfd9de] bg-white", divider: "border-e border-[#cfd9de]", badge: "rounded bg-black/70 text-white", muted: "text-[#536471]", text: "text-[#0f1419]" },
  linkedin: { card: "rounded-lg border border-[#e0e0e0] bg-white", foot: "bg-[#eef3f8]", title: "text-[#191919]", muted: "text-[#666666]" },
  facebook: { card: "border border-[#dadde1] bg-white", foot: "border-t border-[#dadde1] bg-[#f0f2f5]", muted: "text-[#65676b]", title: "text-[#050505]" },
  slack: { card: "rounded bg-white", bar: "rounded bg-[#dddddd]", text: "text-[#1d1c1d]", link: "text-[#1264a3]" },
  discord: { card: "rounded bg-[#2b2d31]", barFallback: "#1e1f22", muted: "text-[#b5bac1]", link: "text-[#00a8fc]", text: "text-[#dbdee1]", img: "rounded" },
  whatsapp: { chat: "bg-[#efeae2]", bubble: "rounded-lg rounded-se-none bg-[#d9fdd3] shadow-sm", card: "rounded-md bg-[#d1f4cc]", title: "text-[#111b21]", muted: "text-[#667781]", link: "text-[#027eb5]" },
  google: { card: "rounded-lg bg-white", favicon: "bg-[#f1f3f4] text-[#4d5156]", name: "text-[#202124]", muted: "text-[#4d5156]", link: "text-[#1a0dab]" },
} as const;

type Status = "ok" | "warn" | "err";
function Preview({ icon, name, children }: { icon: ReactNode; name: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <div className="mb-2 flex items-center gap-2 text-sm font-medium text-text-primary">
        {icon}
        {name}
      </div>
      {children}
    </div>
  );
}
function Pic({ img, ratio, className, label }: { img: Img | null; ratio: string; className?: string; label: string }) {
  return img ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={img.src} alt="" className={cn("block w-full object-cover", className)} style={{ aspectRatio: ratio }} />
  ) : (
    <div className={cn("grid w-full place-items-center", MOCK.noImage, className)} style={{ aspectRatio: ratio }} aria-label={label} role="img">
      <ImageOff size={22} aria-hidden="true" />
    </div>
  );
}

export default function LinkPreviewChecker({ t, c }: ToolProps) {
  const [mode, setMode] = useState<"fields" | "html">("fields");
  const [html, setHtml] = useState(SAMPLE_HTML);
  const [f, setF] = useState<Meta>(() => ({
    url: "https://northwind.dev/blog/faster-ci",
    title: t.sampleTitle,
    description: t.sampleDesc,
    siteName: "Northwind Engineering",
    image: "https://northwind.dev/og/faster-ci.png",
    card: "summary_large_image",
    themeColor: "#4f46e5",
    type: "article",
    ogTitle: true,
    ogDesc: true,
    ogImage: true,
    ogUrl: true,
    twCard: true,
    canonical: true,
    twitterSite: "",
  }));
  const set = <K extends keyof Meta>(k: K, v: Meta[K]) => setF((o) => ({ ...o, [k]: v }));
  const [img, setImg] = useState<Img | null>(null);
  const [imgErr, setImgErr] = useState(false);
  const upRef = useRef<HTMLInputElement>(null);
  useEffect(() => setImg(sampleImage(t.sampleTitle)), [t.sampleTitle]);

  const parsed = useMemo(() => (mode === "html" ? parseHtml(html) : null), [mode, html]);
  const m: Meta = parsed ?? f;
  // Resolve a relative og:image against the page URL for the tags and the "load" button.
  const imageAbs = useMemo(() => {
    if (!m.image) return "";
    try {
      return new URL(m.image, m.url || undefined).href;
    } catch {
      return m.image;
    }
  }, [m.image, m.url]);
  const shown = img && (img.from === "sample" ? mode === "fields" : img.from === "upload" || img.from === imageAbs) ? img : null;
  const large = (m.card || "summary_large_image") === "summary_large_image";
  const domain = host(m.url);

  const checks = useMemo(() => {
    const out: { s: Status; msg: string }[] = [];
    const add = (s: Status, k: string, v: Record<string, string | number> = {}) => out.push({ s, msg: fmt(t[k], v) });
    const tl = Array.from(m.title).length, dl = Array.from(m.description).length;
    if (!m.title) add("err", "cTitleMissing");
    else if (tl > 60) add("warn", "cTitleLong", { n: tl });
    else if (tl < 15) add("warn", "cTitleShort", { n: tl });
    else add("ok", "cTitleOk", { n: tl });
    if (!m.description) add("err", "cDescMissing");
    else if (dl > 160) add("warn", "cDescLong", { n: dl });
    else if (dl < 50) add("warn", "cDescShort", { n: dl });
    else add("ok", "cDescOk", { n: dl });
    if (!m.image) add("err", "cImageMissing");
    else if (!/^https?:\/\//i.test(m.image)) add("warn", "cImageRelative");
    else add("ok", "cImageOk");
    if (shown && shown.from !== "sample") {
      const r = shown.w / shown.h;
      if (shown.w < 600) add("warn", "cImageSmall", { w: shown.w, h: shown.h });
      else if (Math.abs(r - 1.91) > 0.15 && large) add("warn", "cImageRatio", { w: shown.w, h: shown.h });
      else add("ok", "cImageSize", { w: shown.w, h: shown.h });
    }
    if (!m.url) add("warn", "cUrlMissing");
    else if (!/^https:\/\//i.test(m.url)) add("warn", "cUrlHttp");
    else add("ok", "cUrlOk");
    if (parsed) {
      if (!parsed.ogTitle) add("warn", "cOgTitle");
      if (!parsed.ogDesc) add("warn", "cOgDesc");
      if (!parsed.ogUrl) add("warn", "cOgUrl");
      if (!parsed.twCard) add("warn", "cTwCard");
      else if (!/^(summary|summary_large_image|player|app)$/.test(parsed.card)) add("err", "cTwCardBad", { v: parsed.card });
      if (!parsed.siteName) add("warn", "cSiteName");
    }
    return out;
  }, [m, parsed, shown, large, t]);

  const tags = useMemo(() => {
    const L: string[] = [];
    const meta = (attr: string, k: string, v: string) => v && L.push(`<meta ${attr}="${k}" content="${esc(v)}">`);
    if (m.title) L.push(`<title>${esc(m.title)}</title>`);
    meta("name", "description", m.description);
    if (m.url) L.push(`<link rel="canonical" href="${esc(m.url)}">`);
    meta("property", "og:type", m.type || "website");
    meta("property", "og:url", m.url);
    meta("property", "og:title", m.title);
    meta("property", "og:description", m.description);
    meta("property", "og:image", imageAbs);
    if (shown && shown.from !== "sample") {
      meta("property", "og:image:width", String(shown.w));
      meta("property", "og:image:height", String(shown.h));
    }
    meta("property", "og:site_name", m.siteName);
    meta("name", "twitter:card", m.card || "summary_large_image");
    meta("name", "twitter:site", m.twitterSite);
    meta("name", "twitter:title", m.title);
    meta("name", "twitter:description", m.description);
    meta("name", "twitter:image", imageAbs);
    meta("name", "theme-color", m.themeColor);
    return L.join("\n");
  }, [m, imageAbs, shown]);

  const loadRemote = () => {
    setImgErr(false);
    const im = new Image();
    im.referrerPolicy = "no-referrer";
    im.onload = () => setImg({ src: imageAbs, w: im.naturalWidth, h: im.naturalHeight, from: imageAbs });
    im.onerror = () => setImgErr(true);
    im.src = imageAbs;
  };

  const icon = (s: Status) => (s === "ok" ? <CheckCircle size={16} className="mt-0.5 shrink-0 text-semantic-success" aria-hidden="true" /> : s === "warn" ? <AlertCircle size={16} className="mt-0.5 shrink-0 text-semantic-warning" aria-hidden="true" /> : <XCircle size={16} className="mt-0.5 shrink-0 text-semantic-error" aria-hidden="true" />);
  const okCount = checks.filter((x) => x.s === "ok").length;
  const clamp = (n: number) => ({ display: "-webkit-box", WebkitLineClamp: n, WebkitBoxOrient: "vertical" as const, overflow: "hidden" });
  const font = { fontFamily: SANS };

  return (
    <div className="space-y-4">
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <div className="panel min-w-0 space-y-3">
          <LSeg
            label={t.source}
            value={mode}
            onChange={setMode}
            options={[
              { value: "fields", label: t.fields },
              { value: "html", label: t.pasteHtml },
            ]}
          />
          {mode === "html" ? (
            <div>
              <PaneHeader label={t.html} htmlFor="lp-html">
                <Button type="button" size="sm" variant="ghost" onClick={() => parsed && (setF({ ...parsed, card: parsed.card || "summary_large_image" }), setMode("fields"))}>
                  {t.editAsFields}
                </Button>
              </PaneHeader>
              <textarea id="lp-html" className="code-field min-h-72" dir="ltr" wrap="off" spellCheck={false} value={html} onChange={(e) => setHtml(e.target.value)} placeholder={t.htmlPlaceholder} />
              <p className="mt-1 text-xs text-text-tertiary">{t.htmlHint}</p>
            </div>
          ) : (
            <div className="space-y-3">
              <Input label={t.url} value={f.url} onChange={(e) => set("url", e.target.value)} dir="ltr" inputMode="url" />
              <Input label={fmt(t.titleN, { n: Array.from(f.title).length })} value={f.title} onChange={(e) => set("title", e.target.value)} dir="auto" />
              <Field label={fmt(t.descN, { n: Array.from(f.description).length })} htmlFor="lp-desc">
                <textarea id="lp-desc" className="field min-h-20 resize-y" dir="auto" value={f.description} onChange={(e) => set("description", e.target.value)} />
              </Field>
              <Input label={t.siteName} value={f.siteName} onChange={(e) => set("siteName", e.target.value)} dir="auto" />
              <Input label={t.imageUrl} value={f.image} onChange={(e) => set("image", e.target.value)} dir="ltr" />
              <div className="flex flex-wrap items-end gap-3">
                <Select
                  label={t.cardType}
                  value={f.card}
                  onChange={(v) => set("card", v)}
                  containerClassName="w-56"
                  options={[
                    { value: "summary_large_image", label: t.cardLarge },
                    { value: "summary", label: t.cardSmall },
                  ]}
                />
                <ColorField label={t.themeColor} value={/^#[0-9a-f]{6}$/i.test(f.themeColor) ? f.themeColor : "#4f46e5"} onChange={(v) => set("themeColor", v)} />
              </div>
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3">
            <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={() => upRef.current?.click()}>
              <Upload size={15} aria-hidden="true" />
              {t.uploadImage}
            </Button>
            {imageAbs && /^https?:/i.test(imageAbs) && shown?.from !== imageAbs && (
              <Button type="button" size="sm" variant="ghost" onClick={loadRemote}>
                {t.loadImage}
              </Button>
            )}
            <input
              ref={upRef}
              type="file"
              hidden
              accept="image/*"
              aria-label={t.uploadImage}
              onChange={async (e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (!file) return;
                try {
                  const im = await fileImage(file);
                  setImg({ src: im.src, w: im.naturalWidth, h: im.naturalHeight, from: "upload" });
                  setImgErr(false);
                } catch {
                  setImgErr(true);
                }
              }}
            />
            {imgErr ? <ErrorText msg={t.imageFailed} className="mt-0 w-full text-xs" /> : <p className="w-full text-xs text-text-tertiary">{t.imageHint}</p>}
          </div>
        </div>
        <div className="panel min-w-0 space-y-3" aria-live="polite">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-text-primary">{t.checks}</h2>
            <span className="text-sm text-text-secondary tabular-nums">{fmt(t.passed, { n: okCount, total: checks.length })}</span>
          </div>
          <ul className="space-y-2">
            {checks.map((x, i) => (
              <li key={i} className="flex gap-2 text-sm text-text-primary">
                {icon(x.s)}
                <span className="min-w-0">{x.msg}</span>
              </li>
            ))}
          </ul>
          <div className="border-t border-border pt-3">
            <PaneHeader label={t.tags}>
              <CopyButton text={tags} c={c} variant="primary" />
            </PaneHeader>
            <pre dir="ltr" className="max-h-72 overflow-auto whitespace-pre-wrap break-all subpanel font-mono text-xs leading-5 text-text-primary">
              <code>{tags}</code>
            </pre>
          </div>
        </div>
      </div>

      <div className="grid gap-6 rounded-2xl border border-border bg-surface-section p-4 sm:p-6 md:grid-cols-2 xl:grid-cols-3" style={font}>
        <Preview icon={<XLogo size={16} aria-hidden="true" />} name="X">
          {large ? (
            <div className={cn("overflow-hidden", MOCK.x.card)}>
              <div className="relative">
                <Pic img={shown} ratio="1.91/1" label={t.noImage} />
                <span className={cn("absolute bottom-2 start-2 max-w-[80%] truncate px-1.5 py-0.5 text-[13px]", MOCK.x.badge)} dir="ltr">
                  {domain}
                </span>
              </div>
            </div>
          ) : (
            <div className={cn("flex overflow-hidden", MOCK.x.card)}>
              <Pic img={shown} ratio="1/1" className={cn("w-32 shrink-0", MOCK.x.divider)} label={t.noImage} />
              <div className="min-w-0 self-center px-3 py-2 text-[15px]">
                <div className={cn("truncate", MOCK.x.muted)} dir="ltr">
                  {domain}
                </div>
                <div className={cn("truncate", MOCK.x.text)}>{m.title}</div>
                <div className={MOCK.x.muted} style={clamp(2)}>
                  {m.description}
                </div>
              </div>
            </div>
          )}
          {large && (
            <p className="mt-1 truncate text-[13px] text-text-tertiary" dir="ltr">
              {fmt(t.fromDomain, { d: domain })}
            </p>
          )}
        </Preview>

        <Preview icon={<Linkedin size={16} aria-hidden="true" />} name="LinkedIn">
          <div className={cn("overflow-hidden", MOCK.linkedin.card)}>
            <Pic img={shown} ratio="1.91/1" label={t.noImage} />
            <div className={cn("px-3 py-2", MOCK.linkedin.foot)}>
              <div className={cn("text-[14px] font-semibold", MOCK.linkedin.title)} style={clamp(2)}>
                {m.title}
              </div>
              <div className={cn("truncate text-[12px]", MOCK.linkedin.muted)} dir="ltr">
                {domain}
              </div>
            </div>
          </div>
        </Preview>

        <Preview icon={<Facebook size={16} aria-hidden="true" />} name="Facebook">
          <div className={cn("overflow-hidden", MOCK.facebook.card)}>
            <Pic img={shown} ratio="1.91/1" label={t.noImage} />
            <div className={cn("px-3 py-2", MOCK.facebook.foot)}>
              <div className={cn("truncate text-[12px] uppercase", MOCK.facebook.muted)} dir="ltr">
                {domain}
              </div>
              <div className={cn("truncate text-[16px] font-semibold", MOCK.facebook.title)}>{m.title}</div>
              <div className={cn("truncate text-[14px]", MOCK.facebook.muted)}>{m.description}</div>
            </div>
          </div>
        </Preview>

        <Preview icon={<Slack size={16} aria-hidden="true" />} name="Slack">
          <div className={cn("flex gap-3 p-3", MOCK.slack.card)}>
            <span className={cn("w-1 shrink-0", MOCK.slack.bar)} aria-hidden="true" />
            <div className="min-w-0 flex-1 text-[15px]">
              <div className={cn("truncate font-bold", MOCK.slack.text)}>{m.siteName || domain}</div>
              <div className={cn("font-bold", MOCK.slack.link)} style={clamp(2)}>
                {m.title}
              </div>
              <div className={MOCK.slack.text} style={clamp(3)}>
                {m.description}
              </div>
              <div className="mt-2 max-w-[360px] overflow-hidden rounded-lg">
                <Pic img={shown} ratio="1.91/1" label={t.noImage} />
              </div>
            </div>
          </div>
        </Preview>

        <Preview icon={<Discord size={16} aria-hidden="true" />} name="Discord">
          <div className={cn("flex overflow-hidden", MOCK.discord.card)}>
            <span className="w-1 shrink-0" style={{ background: m.themeColor || MOCK.discord.barFallback }} aria-hidden="true" />
            <div className="min-w-0 flex-1 p-3 text-[14px]">
              {m.siteName && <div className={cn("truncate text-[12px]", MOCK.discord.muted)}>{m.siteName}</div>}
              <div className={cn("font-semibold", MOCK.discord.link)} style={clamp(2)}>
                {m.title}
              </div>
              <div className={cn("mt-1", MOCK.discord.text)} style={clamp(3)}>
                {m.description}
              </div>
              <div className={cn("mt-3 max-w-[400px] overflow-hidden", MOCK.discord.img)}>
                <Pic img={shown} ratio="1.91/1" label={t.noImage} />
              </div>
            </div>
          </div>
        </Preview>

        <Preview icon={<Whatsapp size={16} aria-hidden="true" />} name="WhatsApp">
          {/* WhatsApp shows a wide image on top when the shared image is large enough, otherwise a small square thumbnail. */}
          <div className={cn("rounded-lg p-3", MOCK.whatsapp.chat)}>
            <div className={cn("ms-auto max-w-[340px] p-1", MOCK.whatsapp.bubble)}>
              <div className={cn("overflow-hidden", MOCK.whatsapp.card)}>
                {shown && shown.w >= 300 ? <Pic img={shown} ratio="1.91/1" label={t.noImage} /> : null}
                <div className="flex gap-2 p-2">
                  {shown && shown.w < 300 && <Pic img={shown} ratio="1/1" className="w-16 shrink-0 rounded" label={t.noImage} />}
                  <div className="min-w-0 flex-1 text-[13px] leading-[18px]">
                    <div className={cn("font-semibold", MOCK.whatsapp.title)} style={clamp(2)}>
                      {m.title}
                    </div>
                    <div className={MOCK.whatsapp.muted} style={clamp(2)}>
                      {m.description}
                    </div>
                    <div className={cn("truncate", MOCK.whatsapp.muted)} dir="ltr">
                      {domain}
                    </div>
                  </div>
                </div>
              </div>
              <div className={cn("truncate px-1.5 pt-1 text-[14px]", MOCK.whatsapp.link)} dir="ltr">
                {m.url || `https://${domain}/`}
              </div>
            </div>
          </div>
        </Preview>

        <Preview icon={<Search size={16} aria-hidden="true" />} name="Google">
          <div className={cn("p-4", MOCK.google.card)}>
            <div className="flex items-center gap-3">
              <span className={cn("grid h-7 w-7 shrink-0 place-items-center rounded-full text-[12px] font-semibold", MOCK.google.favicon)}>{(m.siteName || domain).slice(0, 1).toUpperCase()}</span>
              <div className="min-w-0">
                <div className={cn("truncate text-[14px]", MOCK.google.name)}>{m.siteName || domain}</div>
                <div className={cn("truncate text-[12px]", MOCK.google.muted)} dir="ltr">
                  {crumbs(m.url)}
                </div>
              </div>
            </div>
            <div className={cn("mt-1 truncate text-[20px] leading-7", MOCK.google.link)}>{Array.from(m.title).length > 60 ? Array.from(m.title).slice(0, 58).join("") + " ..." : m.title}</div>
            <div className={cn("text-[14px] leading-[22px]", MOCK.google.muted)} style={clamp(2)}>
              {m.description}
            </div>
          </div>
        </Preview>
      </div>
      <p className="text-xs text-text-tertiary">{t.disclaimer}</p>
    </div>
  );
}

