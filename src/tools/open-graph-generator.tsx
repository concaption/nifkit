"use client";
import { DateTimePicker } from "@/components/ui/DatePicker";
import { useMemo, useState } from "react";
import { Image as ImageIcon } from "@/components/icons";
import { Check, Segmented, type ToolProps } from "./kit";
import { CodeOut, GenLayout, Grid, Pick, Section, Txt } from "./_devops/ui";

type OgType = "website" | "article" | "product" | "profile" | "video.other";
type S = {
  type: OgType;
  title: string;
  desc: string;
  url: string;
  site: string;
  locale: string;
  image: string;
  imageAlt: string;
  imageW: string;
  imageH: string;
  card: "summary_large_image" | "summary";
  twSite: string;
  twCreator: string;
  published: string;
  modified: string;
  author: string;
  section: string;
  tags: string;
  price: string;
  currency: string;
  first: string;
  last: string;
  username: string;
  twitterDupes: boolean;
};

const START: S = {
  type: "website",
  title: "Acme Analytics - Simple website stats",
  desc: "Privacy-friendly analytics without cookies. Set up in two minutes.",
  url: "https://acme.example/",
  site: "Acme",
  locale: "en_US",
  image: "",
  imageAlt: "",
  imageW: "1200",
  imageH: "630",
  card: "summary_large_image",
  twSite: "",
  twCreator: "",
  published: "",
  modified: "",
  author: "",
  section: "",
  tags: "",
  price: "",
  currency: "USD",
  first: "",
  last: "",
  username: "",
  twitterDupes: false,
};

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const at = (s: string) => (s.trim() ? (s.trim().startsWith("@") ? s.trim() : "@" + s.trim()) : "");

function gen(s: S) {
  const tags: string[] = [];
  const p = (k: string, v: string) => v.trim() && tags.push(`<meta property="${k}" content="${esc(v.trim())}">`);
  const n = (k: string, v: string) => v.trim() && tags.push(`<meta name="${k}" content="${esc(v.trim())}">`);
  p("og:type", s.type === "product" ? "product" : s.type);
  p("og:title", s.title);
  p("og:description", s.desc);
  p("og:url", s.url);
  p("og:site_name", s.site);
  p("og:locale", s.locale);
  if (s.image.trim()) {
    p("og:image", s.image);
    if (s.image.startsWith("https://")) p("og:image:secure_url", s.image);
    p("og:image:width", s.imageW);
    p("og:image:height", s.imageH);
    p("og:image:alt", s.imageAlt);
  }
  if (s.type === "article") {
    const iso = (d: string) => (d ? new Date(d).toISOString() : "");
    p("article:published_time", iso(s.published));
    p("article:modified_time", iso(s.modified));
    p("article:author", s.author);
    p("article:section", s.section);
    for (const tg of s.tags.split(",").map((x) => x.trim()).filter(Boolean)) p("article:tag", tg);
  }
  if (s.type === "product") {
    p("product:price:amount", s.price);
    p("product:price:currency", s.currency);
  }
  if (s.type === "profile") {
    p("profile:first_name", s.first);
    p("profile:last_name", s.last);
    p("profile:username", s.username);
  }
  n("twitter:card", s.card);
  n("twitter:site", at(s.twSite));
  n("twitter:creator", at(s.twCreator));
  if (s.twitterDupes) {
    n("twitter:title", s.title);
    n("twitter:description", s.desc);
    if (s.image.trim()) {
      n("twitter:image", s.image);
      n("twitter:image:alt", s.imageAlt);
    }
  }
  return tags.join("\n") + "\n";
}

function host(u: string) {
  try {
    return new URL(u).host;
  } catch {
    return "example.com";
  }
}

function Img({ src, alt, className, t }: { src: string; alt: string; className: string; t: Record<string, string> }) {
  const [failed, setFailed] = useState("");
  if (!src.trim() || failed === src)
    return (
      <div className={`${className} grid place-items-center bg-surface-section text-text-tertiary`}>
        <span className="flex flex-col items-center gap-1 text-xs">
          <ImageIcon size={22} aria-hidden="true" />
          {src.trim() ? t.imgFail : t.noImage}
        </span>
      </div>
    );
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt={alt} className={`${className} object-cover`} referrerPolicy="no-referrer" onError={() => setFailed(src)} />;
}

export default function OpenGraphGenerator({ t, c }: ToolProps) {
  const [s, setS] = useState<S>(START);
  const [view, setView] = useState<"fb" | "x" | "li">("fb");
  const up = (p: Partial<S>) => setS((x) => ({ ...x, ...p }));
  const html = useMemo(() => gen(s), [s]);
  const warn: string[] = [];
  if (!s.image.trim()) warn.push(t.w_image);
  else if (!/^https?:\/\//.test(s.image.trim())) warn.push(t.w_imageAbs);
  if (s.title.length > 90) warn.push(t.w_title);
  if (s.desc.length > 200) warn.push(t.w_desc);
  if (!/^https?:\/\//.test(s.url.trim())) warn.push(t.w_url);
  const h = host(s.url);

  return (
    <GenLayout
      form={
        <>
          <Section title={t.page}>
            <Pick
              label={t.type}
              value={s.type}
              set={(type) => up({ type })}
              options={[
                { value: "website", label: t.t_website },
                { value: "article", label: t.t_article },
                { value: "product", label: t.t_product },
                { value: "profile", label: t.t_profile },
                { value: "video.other", label: t.t_video },
              ]}
            />
            <Txt label={t.title} value={s.title} set={(v) => up({ title: v })} mono={false} />
            <Txt label={t.desc} value={s.desc} set={(v) => up({ desc: v })} mono={false} />
            <Grid>
              <Txt label={t.url} value={s.url} set={(v) => up({ url: v })} />
              <Txt label={t.site} value={s.site} set={(v) => up({ site: v })} mono={false} />
              <Txt label={t.locale} value={s.locale} set={(v) => up({ locale: v })} placeholder="en_US" />
            </Grid>
          </Section>
          <Section title={t.imageTitle}>
            <Txt label={t.image} value={s.image} set={(v) => up({ image: v })} placeholder="https://example.com/og.png" hint={t.imageHint} />
            <Grid cols={3}>
              <Txt label={t.imageAlt} value={s.imageAlt} set={(v) => up({ imageAlt: v })} mono={false} />
              <Txt label={t.width} value={s.imageW} set={(v) => up({ imageW: v.replace(/\D/g, "") })} />
              <Txt label={t.height} value={s.imageH} set={(v) => up({ imageH: v.replace(/\D/g, "") })} />
            </Grid>
          </Section>
          {s.type === "article" && (
            <Section title={t.t_article}>
              <Grid>
                <DateTimePicker label={t.published} value={s.published} onChange={(v) => up({ published: v })} clearable />
                <DateTimePicker label={t.modified} value={s.modified} onChange={(v) => up({ modified: v })} clearable />
                <Txt label={t.author} value={s.author} set={(v) => up({ author: v })} hint={t.authorHint} />
                <Txt label={t.section} value={s.section} set={(v) => up({ section: v })} mono={false} />
              </Grid>
              <Txt label={t.tags} value={s.tags} set={(v) => up({ tags: v })} mono={false} hint={t.tagsHint} />
            </Section>
          )}
          {s.type === "product" && (
            <Section title={t.t_product}>
              <Grid>
                <Txt label={t.price} value={s.price} set={(v) => up({ price: v.replace(/[^\d.]/g, "") })} />
                <Txt label={t.currency} value={s.currency} set={(v) => up({ currency: v.toUpperCase() })} />
              </Grid>
            </Section>
          )}
          {s.type === "profile" && (
            <Section title={t.t_profile}>
              <Grid cols={3}>
                <Txt label={t.first} value={s.first} set={(v) => up({ first: v })} mono={false} />
                <Txt label={t.last} value={s.last} set={(v) => up({ last: v })} mono={false} />
                <Txt label={t.username} value={s.username} set={(v) => up({ username: v })} />
              </Grid>
            </Section>
          )}
          <Section title={t.x}>
            <Segmented label={t.card} showLabel value={s.card} onChange={(card) => up({ card })} options={[{ value: "summary_large_image", label: t.cardLarge }, { value: "summary", label: t.cardSmall }]} />
            <Grid>
              <Txt label={t.twSite} value={s.twSite} set={(v) => up({ twSite: v })} placeholder="@brand" />
              <Txt label={t.twCreator} value={s.twCreator} set={(v) => up({ twCreator: v })} placeholder="@author" />
            </Grid>
            <Check label={t.dupes} v={s.twitterDupes} set={(b) => up({ twitterDupes: b })} />
          </Section>
        </>
      }
      code={
        <>
          <div className="panel space-y-3">
            <Segmented label={t.preview} value={view} onChange={setView} options={[{ value: "fb", label: "Facebook" }, { value: "x", label: "X" }, { value: "li", label: "LinkedIn" }]} />
            <div dir="ltr">
              {view === "fb" && (
                <div className="overflow-hidden rounded-lg border border-border bg-surface-card">
                  <Img src={s.image} alt={s.imageAlt} className="aspect-[1.91/1] w-full" t={t} />
                  <div className="border-t border-border bg-surface-section px-3 py-2">
                    <p className="truncate text-[11px] uppercase text-text-tertiary">{h}</p>
                    <p className="line-clamp-2 text-[15px] font-semibold text-text-primary">{s.title}</p>
                    <p className="line-clamp-1 text-sm text-text-secondary">{s.desc}</p>
                  </div>
                </div>
              )}
              {view === "x" &&
                (s.card === "summary" ? (
                  <div className="flex overflow-hidden rounded-2xl border border-border bg-surface-card">
                    <Img src={s.image} alt={s.imageAlt} className="aspect-square w-28 shrink-0" t={t} />
                    <div className="min-w-0 border-s border-border px-3 py-2">
                      <p className="truncate text-xs text-text-tertiary">{h}</p>
                      <p className="truncate text-sm text-text-primary">{s.title}</p>
                      <p className="line-clamp-2 text-sm text-text-secondary">{s.desc}</p>
                    </div>
                  </div>
                ) : (
                  <div>
                    <div className="relative overflow-hidden rounded-2xl border border-border">
                      <Img src={s.image} alt={s.imageAlt} className="aspect-[1.91/1] w-full" t={t} />
                      <span className="absolute bottom-2 start-2 max-w-[80%] truncate rounded-sm bg-black/60 px-1.5 py-0.5 text-xs text-white">{s.title}</span>
                    </div>
                    <p className="mt-1 text-xs text-text-tertiary">{h}</p>
                  </div>
                ))}
              {view === "li" && (
                <div className="overflow-hidden rounded-lg border border-border bg-surface-card">
                  <Img src={s.image} alt={s.imageAlt} className="aspect-[1.91/1] w-full" t={t} />
                  <div className="px-3 py-2">
                    <p className="line-clamp-2 text-sm font-semibold text-text-primary">{s.title}</p>
                    <p className="text-xs text-text-tertiary">{h}</p>
                  </div>
                </div>
              )}
            </div>
            <p className="text-xs text-text-tertiary">{t.previewNote}</p>
          </div>
          <CodeOut value={html} c={c} label="HTML <head>" filename="open-graph.html" rows={14} warnings={warn} />
        </>
      }
    />
  );
}
