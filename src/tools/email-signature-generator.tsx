"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Check as CheckIcon, Copy } from "@/components/icons";
import { Check, Controls, DownloadButton, Field, Output, Panel, PaneHeader, Segmented, copyText, type ToolProps } from "./kit";

type Sig = {
  name: string; title: string; company: string; phone: string; mobile: string; email: string; website: string; address: string;
  photo: string; logo: string; linkedin: string; x: string; cta: string; ctaUrl: string; disclaimer: string;
  layout: "classic" | "photo" | "compact" | "minimal"; accent: string; font: string; size: string; divider: boolean; roundPhoto: boolean;
};

const DEFAULT: Sig = {
  name: "Alex Morgan", title: "Head of Partnerships", company: "Northwind Logistics", phone: "+1 415 555 0134", mobile: "", email: "alex@northwind.example", website: "northwind.example", address: "",
  photo: "", logo: "", linkedin: "https://www.linkedin.com/in/alexmorgan", x: "", cta: "Book a 15-minute call", ctaUrl: "", disclaimer: "",
  layout: "classic", accent: "#2563eb", font: "Arial, Helvetica, sans-serif", size: "14", divider: true, roundPhoto: true,
};
const STORE = "nifkit:email-signature";
const FONTS = ["Arial, Helvetica, sans-serif", "Helvetica, Arial, sans-serif", "Verdana, Geneva, sans-serif", "Tahoma, Geneva, sans-serif", "'Trebuchet MS', Helvetica, sans-serif", "Georgia, serif", "'Times New Roman', Times, serif", "'Courier New', Courier, monospace"];

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const url = (s: string) => {
  const v = s.trim();
  if (!v) return "";
  if (/^(https?:|mailto:|tel:)/i.test(v)) return v;
  if (/^javascript:/i.test(v)) return "";
  return `https://${v}`;
};
const tel = (s: string) => `tel:${s.replace(/[^\d+]/g, "")}`;

function buildHtml(s: Sig, labels: Record<string, string>) {
  const size = Number(s.size) || 14;
  const base = `font-family:${s.font};font-size:${size}px;line-height:1.45;color:#333333;`;
  const link = (href: string, text: string) => (href ? `<a href="${esc(href)}" style="color:${s.accent};text-decoration:none;">${esc(text)}</a>` : esc(text));
  const nameHtml = `<span style="font-size:${size + 3}px;font-weight:bold;color:#111111;">${esc(s.name)}</span>`;
  const role = [s.title, s.company].filter(Boolean).map(esc).join(` <span style="color:#bbbbbb;">|</span> `);
  const contacts: string[] = [];
  if (s.phone) contacts.push(`${esc(labels.phoneShort)} ${link(tel(s.phone), s.phone)}`);
  if (s.mobile) contacts.push(`${esc(labels.mobileShort)} ${link(tel(s.mobile), s.mobile)}`);
  if (s.email) contacts.push(link(`mailto:${s.email.trim()}`, s.email.trim()));
  if (s.website) contacts.push(link(url(s.website), s.website.replace(/^https?:\/\//, "").replace(/\/$/, "")));
  const socials: string[] = [];
  if (s.linkedin) socials.push(link(url(s.linkedin), "LinkedIn"));
  if (s.x) socials.push(link(url(s.x), "X"));
  const sep = ` <span style="color:#bbbbbb;">&middot;</span> `;
  const lines: string[] = [];
  if (role) lines.push(`<span style="color:#555555;">${role}</span>`);
  if (contacts.length) lines.push(contacts.join(sep));
  if (s.address) lines.push(`<span style="color:#777777;">${esc(s.address)}</span>`);
  if (socials.length) lines.push(socials.join(sep));
  if (s.cta && s.ctaUrl) lines.push(`<a href="${esc(url(s.ctaUrl))}" style="color:${s.accent};font-weight:bold;text-decoration:none;">${esc(s.cta)} &rarr;</a>`);
  const logo = s.logo ? `<img src="${esc(url(s.logo))}" alt="${esc(s.company || "logo")}" height="32" style="display:block;height:32px;width:auto;border:0;margin-top:8px;">` : "";
  const photo = s.photo ? `<img src="${esc(url(s.photo))}" alt="${esc(s.name)}" width="80" height="80" style="display:block;width:80px;height:80px;border:0;${s.roundPhoto ? "border-radius:40px;" : "border-radius:6px;"}object-fit:cover;">` : "";
  const disclaimer = s.disclaimer ? `<tr><td colspan="3" style="padding-top:10px;font-size:${Math.max(10, size - 3)}px;color:#999999;line-height:1.4;">${esc(s.disclaimer).replace(/\n/g, "<br>")}</td></tr>` : "";
  const textBlock = `${nameHtml}${lines.length ? "<br>" + lines.join("<br>") : ""}${logo}`;

  let body: string;
  if (s.layout === "compact") {
    const parts = [nameHtml, role, ...contacts].filter(Boolean);
    body = `<tr><td style="${base}">${parts.join(sep)}${socials.length ? sep + socials.join(sep) : ""}</td></tr>`;
  } else if (s.layout === "minimal") {
    body = `<tr><td style="${base}">${nameHtml}${role ? "<br>" + `<span style="color:#555555;">${role}</span>` : ""}${s.website ? "<br>" + link(url(s.website), s.website.replace(/^https?:\/\//, "")) : ""}</td></tr>`;
  } else if (s.layout === "photo" && photo) {
    body = `<tr><td valign="top" style="padding-right:14px;">${photo}</td>${s.divider ? `<td style="border-left:2px solid ${s.accent};padding-right:14px;">&nbsp;</td>` : ""}<td valign="top" style="${base}">${textBlock}</td></tr>`;
  } else {
    body = `<tr><td style="${base}${s.divider ? `border-left:3px solid ${s.accent};padding-left:12px;` : ""}">${textBlock}</td></tr>`;
  }
  return `<table cellpadding="0" cellspacing="0" border="0" role="presentation" style="border-collapse:collapse;${base}">${body}${disclaimer}</table>`;
}

function buildText(s: Sig) {
  return [s.name, [s.title, s.company].filter(Boolean).join(" | "), [s.phone, s.mobile, s.email, s.website].filter(Boolean).join(" | "), s.address, [s.linkedin, s.x].filter(Boolean).join(" | "), s.cta && s.ctaUrl ? `${s.cta}: ${url(s.ctaUrl)}` : "", s.disclaimer]
    .filter(Boolean)
    .join("\n");
}

export default function EmailSignatureGenerator({ t, c }: ToolProps) {
  const [s, setS] = useState<Sig>(DEFAULT);
  const [copied, setCopied] = useState(false);
  const loaded = useRef(false);
  const previewRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORE);
      if (raw) setS({ ...DEFAULT, ...(JSON.parse(raw) as Partial<Sig>) });
    } catch {}
    loaded.current = true;
  }, []);
  useEffect(() => {
    if (!loaded.current) return;
    try {
      localStorage.setItem(STORE, JSON.stringify(s));
    } catch {}
  }, [s]);

  const set = <K extends keyof Sig>(k: K, v: Sig[K]) => setS((p) => ({ ...p, [k]: v }));
  const html = useMemo(() => buildHtml(s, t), [s, t]);
  const text = useMemo(() => buildText(s), [s]);

  async function copyRich() {
    try {
      if (typeof ClipboardItem !== "undefined" && navigator.clipboard?.write) {
        await navigator.clipboard.write([new ClipboardItem({ "text/html": new Blob([html], { type: "text/html" }), "text/plain": new Blob([text], { type: "text/plain" }) })]);
      } else throw new Error("no ClipboardItem");
    } catch {
      // Fallback: select the rendered preview and copy it as rich text.
      const el = previewRef.current;
      if (el) {
        const range = document.createRange();
        range.selectNodeContents(el);
        const sel = window.getSelection();
        sel?.removeAllRanges();
        sel?.addRange(range);
        document.execCommand("copy");
        sel?.removeAllRanges();
      } else await copyText(text);
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  const txt = (k: keyof Sig, label: string, dir: "auto" | "ltr" = "auto", placeholder?: string) => (
    <div className="w-full sm:w-[calc(50%-0.5rem)]">
      <Input label={label} value={s[k] as string} onChange={(e) => set(k, e.target.value as never)} dir={dir} placeholder={placeholder} />
    </div>
  );

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="min-w-0 space-y-4">
          <Panel className="flex flex-wrap gap-4">
            {txt("name", t.name)}
            {txt("title", t.title)}
            {txt("company", t.company)}
            {txt("email", t.email, "ltr")}
            {txt("phone", t.phone, "ltr")}
            {txt("mobile", t.mobile, "ltr")}
            {txt("website", t.website, "ltr")}
            {txt("address", t.address)}
            {txt("linkedin", "LinkedIn URL", "ltr")}
            {txt("x", "X URL", "ltr")}
            {txt("cta", t.cta)}
            {txt("ctaUrl", t.ctaUrl, "ltr", "https://")}
            {txt("photo", t.photo, "ltr", "https://")}
            {txt("logo", t.logo, "ltr", "https://")}
            <Field label={t.disclaimer} className="w-full">
              <textarea className="field min-h-16" rows={2} value={s.disclaimer} onChange={(e) => set("disclaimer", e.target.value)} dir="auto" aria-label={t.disclaimer} />
            </Field>
            <p className="w-full text-xs text-text-tertiary">{t.imgNote}</p>
          </Panel>
          <Controls>
            <Segmented
              label={t.layout}
              showLabel
              value={s.layout}
              onChange={(v) => set("layout", v)}
              options={[
                { value: "classic", label: t.classic },
                { value: "photo", label: t.withPhoto },
                { value: "compact", label: t.compact },
                { value: "minimal", label: t.minimal },
              ]}
            />
            <Field label={t.accent}>
              <input type="color" className="color-input" value={s.accent} onChange={(e) => set("accent", e.target.value)} aria-label={t.accent} />
            </Field>
            <Select label={t.font} options={FONTS.map((f) => ({ value: f, label: f.split(",")[0].replace(/'/g, "") }))} value={s.font} onChange={(v) => set("font", v)} containerClassName="w-full sm:w-48" />
            <Select label={t.size} options={["12", "13", "14", "15", "16"].map((v) => ({ value: v, label: `${v} px` }))} value={s.size} onChange={(v) => set("size", v)} containerClassName="w-28" />
            <Check label={t.divider} v={s.divider} set={(v) => set("divider", v)} />
            {s.layout === "photo" && <Check label={t.round} v={s.roundPhoto} set={(v) => set("roundPhoto", v)} />}
            <Button size="sm" variant="ghost" onClick={() => setS(DEFAULT)}>
              {t.reset}
            </Button>
          </Controls>
        </div>
        <div className="min-w-0 space-y-4">
          <Panel className="space-y-3">
            <PaneHeader label={t.previewTitle}>
              <Button size="sm" variant="primary" className="gap-1.5" onClick={copyRich}>
                {copied ? <CheckIcon size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />}
                {copied ? c.copied : t.copySig}
              </Button>
            </PaneHeader>
            {/* Signatures render on white in almost every mail client, so the preview does too. */}
            <div className="overflow-auto rounded-xl border border-border bg-white p-5" style={{ colorScheme: "light" }}>
              <div ref={previewRef} dangerouslySetInnerHTML={{ __html: html }} />
            </div>
            {s.layout === "photo" && !s.photo && <p className="text-xs text-semantic-warning">{t.needPhoto}</p>}
            <div className="space-y-1 text-[13px] text-text-secondary">
              <p className="font-medium text-text-primary">{t.howTo}</p>
              <p>{t.howGmail}</p>
              <p>{t.howOutlook}</p>
              <p>{t.howApple}</p>
            </div>
          </Panel>
          <Panel className="space-y-3">
            <PaneHeader label={t.rawHtml}>
              <DownloadButton data={`<!doctype html><html><head><meta charset="utf-8"><title>Signature</title></head><body>${html}</body></html>`} filename="email-signature.html" type="text/html;charset=utf-8" c={c} />
            </PaneHeader>
            <Output value={html} c={c} label={t.htmlCode} rows={6} />
            <Output value={text} c={c} label={t.plain} rows={5} mono={false} />
          </Panel>
        </div>
      </div>
    </div>
  );
}
