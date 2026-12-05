"use client";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ComponentType } from "react";
import * as I from "@/components/icons";
import { cn } from "@/lib/utils";
import { CopyButton, DownloadButton, Field, MoreOptions, Panel, type ToolProps } from "./kit";
import { Chips, CodeBox, SplitLayout } from "./_devdocs/ui";

type Style = "flat" | "flat-square" | "plastic" | "for-the-badge";

const PRESETS: [string, string][] = [
  ["brightgreen", "#44cc11"],
  ["green", "#97ca00"],
  ["yellow", "#dfb317"],
  ["orange", "#fe7d37"],
  ["red", "#e05d44"],
  ["blue", "#007ec6"],
  ["purple", "#8250df"],
  ["grey", "#555555"],
  ["lightgrey", "#9f9f9f"],
  ["black", "#111111"],
];

// Icon choices: brand logos map to a shields.io logo name; drawn icons are local only.
const ICONS: { id: string; icon: ComponentType<{ size?: number; color?: string; strokeWidth?: number }>; shields?: string }[] = [
  { id: "github", icon: I.Github, shields: "github" },
  { id: "x", icon: I.XLogo, shields: "x" },
  { id: "linkedin", icon: I.Linkedin, shields: "linkedin" },
  { id: "youtube", icon: I.Youtube, shields: "youtube" },
  { id: "discord", icon: I.Discord, shields: "discord" },
  { id: "mastodon", icon: I.Mastodon, shields: "mastodon" },
  { id: "bluesky", icon: I.Bluesky, shields: "bluesky" },
  { id: "check", icon: I.Check },
  { id: "shield", icon: I.ShieldCheck },
  { id: "package", icon: I.Package },
  { id: "code", icon: I.Code },
  { id: "terminal", icon: I.Terminal },
  { id: "branch", icon: I.GitBranch },
  { id: "bug", icon: I.Bug },
  { id: "star", icon: I.Star },
  { id: "heart", icon: I.Heart },
  { id: "rocket", icon: I.Rocket },
  { id: "book", icon: I.BookOpen },
  { id: "download", icon: I.Download },
  { id: "zap", icon: I.Zap },
];

const esc = (s: string) => s.replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch]!);

/** Pick dark or white text for a background colour. */
function textOn(hex: string) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return "#fff";
  const n = parseInt(m[1], 16);
  const lum = (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
  return lum > 0.7 ? "#333" : "#fff";
}

let ctx: CanvasRenderingContext2D | null = null;
function measure(text: string, font: string, spacing = 0) {
  if (typeof document === "undefined") return text.length * 7;
  ctx ??= document.createElement("canvas").getContext("2d");
  if (!ctx) return text.length * 7;
  ctx.font = font;
  return ctx.measureText(text).width + spacing * text.length;
}

function badgeSvg(o: { label: string; message: string; labelColor: string; color: string; style: Style; icon: string | null }) {
  const big = o.style === "for-the-badge";
  const label = big ? o.label.toUpperCase() : o.label;
  const message = big ? o.message.toUpperCase() : o.message;
  const h = big ? 28 : o.style === "plastic" ? 18 : 20;
  const font = big ? "bold 10px Verdana, DejaVu Sans, sans-serif" : "11px Verdana, DejaVu Sans, sans-serif";
  const spacing = big ? 1.2 : 0;
  const pad = big ? 12 : 6;
  const iconSize = big ? 14 : 13;
  const iconW = o.icon ? iconSize + (label ? 4 : 4) : 0;
  const hasLabel = Boolean(label || o.icon);
  const tw = label ? measure(label, font, spacing) : 0;
  const lw = hasLabel ? Math.round(tw + (label ? pad * 2 : pad + 2) + iconW) : 0;
  const mw = Math.round(measure(message, font, spacing) + pad * 2);
  const w = lw + mw;
  const rx = o.style === "flat" ? 3 : o.style === "plastic" ? 4 : 0;
  const ty = big ? 18 : o.style === "plastic" ? 13 : 14;
  const lc = hasLabel ? o.labelColor : o.color;
  const lText = textOn(lc);
  const mText = textOn(o.color);
  const shadow = !big && o.style !== "flat-square";
  const fontAttr = `font-family="Verdana,Geneva,DejaVu Sans,sans-serif" font-size="${big ? 10 : 11}"${big ? ' font-weight="bold" letter-spacing="1.2"' : ""}`;
  const txt = (s: string, cx: number, fill: string) =>
    !s ? "" : (shadow && fill === "#fff" ? `<text x="${cx}" y="${ty + 1}" fill="#010101" fill-opacity=".3">${esc(s)}</text>` : "") + `<text x="${cx}" y="${ty}" fill="${fill}">${esc(s)}</text>`;
  const grad =
    o.style === "flat"
      ? `<linearGradient id="g" x2="0" y2="100%"><stop offset="0" stop-color="#bbb" stop-opacity=".1"/><stop offset="1" stop-opacity=".1"/></linearGradient>`
      : o.style === "plastic"
        ? `<linearGradient id="g" x2="0" y2="100%"><stop offset="0" stop-color="#fff" stop-opacity=".7"/><stop offset=".1" stop-color="#aaa" stop-opacity=".1"/><stop offset=".9" stop-opacity=".3"/><stop offset="1" stop-opacity=".5"/></linearGradient>`
        : "";
  const labelText = [o.label, o.message].filter(Boolean).join(": ");
  const iconX = label ? pad : Math.round((lw - iconSize) / 2);
  const icon = o.icon ? `<g transform="translate(${iconX} ${(h - iconSize) / 2})">${o.icon.replace(/__C__/g, lText)}</g>` : "";
  const labelCx = Math.round((pad + iconW + tw / 2) * 10) / 10;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" role="img" aria-label="${esc(labelText)}">` +
    `<title>${esc(labelText)}</title>${grad}` +
    `<clipPath id="r"><rect width="${w}" height="${h}" rx="${rx}" fill="#fff"/></clipPath>` +
    `<g clip-path="url(#r)">${hasLabel ? `<rect width="${lw}" height="${h}" fill="${lc}"/>` : ""}<rect x="${lw}" width="${mw}" height="${h}" fill="${o.color}"/>${grad ? `<rect width="${w}" height="${h}" fill="url(#g)"/>` : ""}</g>` +
    icon +
    `<g text-anchor="middle" ${fontAttr}>${txt(label, o.icon ? labelCx : lw / 2, lText)}${txt(message, lw + mw / 2, mText)}</g>` +
    `</svg>`
  );
}

function b64(s: string) {
  const bytes = new TextEncoder().encode(s);
  let bin = "";
  bytes.forEach((b) => (bin += String.fromCharCode(b)));
  return btoa(bin);
}

const shEsc = (s: string) => encodeURIComponent(s.replace(/-/g, "--").replace(/_/g, "__")).replace(/%20/g, "_");

function ColorField({ label, value, set, id }: { label: string; value: string; set: (v: string) => void; id: string }) {
  return (
    <Field label={label} htmlFor={id}>
      <div className="flex items-center gap-2">
        <input type="color" className="color-input shrink-0" value={/^#[0-9a-f]{6}$/i.test(value) ? value : "#000000"} onChange={(e) => set(e.target.value)} aria-label={label} />
        <input id={id} className="field min-w-0 font-mono text-[13px]" dir="ltr" value={value} onChange={(e) => set(e.target.value)} spellCheck={false} />
      </div>
    </Field>
  );
}

export default function BadgeGenerator({ t, c }: ToolProps) {
  const [label, setLabel] = useState("build");
  const [message, setMessage] = useState("passing");
  const [labelColor, setLabelColor] = useState("#555555");
  const [color, setColor] = useState("#44cc11");
  const [style, setStyle] = useState<Style>("flat");
  const [iconId, setIconId] = useState("github");
  const [link, setLink] = useState("https://github.com/acme/project/actions");
  const [iconMarkup, setIconMarkup] = useState<string | null>(null);
  const [outFmt, setOutFmt] = useState("Markdown");
  const [, setFontsReady] = useState(0);
  const holder = useRef<HTMLDivElement>(null);
  const iconDef = ICONS.find((x) => x.id === iconId);

  // Re-measure once web fonts settle.
  useEffect(() => {
    document.fonts?.ready.then(() => setFontsReady((n) => n + 1));
  }, []);

  // Read the chosen icon's SVG from a hidden render so the badge can embed it.
  useLayoutEffect(() => {
    const svg = holder.current?.querySelector("svg");
    if (!iconDef || !svg) return setIconMarkup(null);
    const clone = svg.cloneNode(true) as SVGSVGElement;
    clone.removeAttribute("class");
    clone.removeAttribute("aria-hidden");
    setIconMarkup(clone.outerHTML.replace(/#c0ffee/gi, "__C__"));
  }, [iconId, iconDef, style]);

  const size = style === "for-the-badge" ? 14 : 13;
  const svg = useMemo(() => badgeSvg({ label: label.trim(), message: message.trim() || "-", labelColor, color, style, icon: iconMarkup }), [label, message, labelColor, color, style, iconMarkup]);
  const dataUri = `data:image/svg+xml;base64,${b64(svg)}`;
  const alt = [label, message].filter((x) => x.trim()).join(": ");
  const img = `![${alt}](${dataUri})`;
  const markdown = link.trim() ? `[${img}](${link.trim()})` : img;
  const htmlImg = `<img alt="${esc(alt)}" src="${dataUri}">`;
  const html = link.trim() ? `<a href="${esc(link.trim())}">${htmlImg}</a>` : htmlImg;
  const hex = (x: string) => x.replace(/^#/, "");
  const q = new URLSearchParams();
  if (style !== "flat") q.set("style", style);
  if (iconDef?.shields) q.set("logo", iconDef.shields);
  if (label.trim() && hex(labelColor).toLowerCase() !== "555555") q.set("labelColor", hex(labelColor));
  const shields = `https://img.shields.io/badge/${label.trim() ? shEsc(label.trim()) + "-" : ""}${shEsc(message.trim() || "-")}-${hex(color)}${q.toString() ? "?" + q.toString() : ""}`;

  const outputs: [string, string][] = [
    ["Markdown", markdown],
    ["HTML", html],
    ["SVG", svg],
    ["shields", shields],
  ];
  const current = outputs.find(([k]) => k === outFmt) ?? outputs[0];
  const styles: Style[] = ["flat", "flat-square", "plastic", "for-the-badge"];
  const styleUri = (st: Style) => `data:image/svg+xml;base64,${b64(badgeSvg({ label: label.trim(), message: message.trim() || "-", labelColor, color, style: st, icon: iconMarkup }))}`;
  const tile = (on: boolean) =>
    cn("grid place-items-center rounded-xl border bg-surface-card transition-colors focus-visible:shadow-focus focus-visible:outline-none", on ? "border-brand-primary bg-brand-primary-light/40" : "border-border hover:border-border-hover");

  return (
    <SplitLayout
      resultFirst
      form={
        <Panel className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t.label} htmlFor="bg-label">
              <input id="bg-label" className="field" dir="auto" value={label} onChange={(e) => setLabel(e.target.value)} placeholder={t.labelPh} />
            </Field>
            <Field label={t.message} htmlFor="bg-msg">
              <input id="bg-msg" className="field" dir="auto" value={message} onChange={(e) => setMessage(e.target.value)} />
            </Field>
          </div>
          <div>
            <span className="label" id="bg-colour">{t.messageColor}</span>
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-labelledby="bg-colour">
              {PRESETS.map(([name, v]) => (
                <button
                  key={name}
                  type="button"
                  title={name}
                  aria-label={name}
                  aria-pressed={color.toLowerCase() === v}
                  onClick={() => setColor(v)}
                  className={cn("h-8 w-8 rounded-full border border-border shadow-xs transition-transform hover:scale-105 focus-visible:shadow-focus focus-visible:outline-none", color.toLowerCase() === v && "ring-2 ring-brand-primary ring-offset-2 ring-offset-surface-card")}
                  style={{ background: v }}
                />
              ))}
              <label className="relative ms-1 inline-flex h-8 items-center gap-1.5 rounded-full border border-border bg-surface-card ps-1 pe-2.5 text-xs text-text-secondary hover:border-border-hover">
                <input type="color" className="color-input h-6 w-6 shrink-0 touch:h-9 touch:w-9" value={/^#[0-9a-f]{6}$/i.test(color) ? color : "#000000"} onChange={(e) => setColor(e.target.value)} aria-label={t.custom} />
                <span dir="ltr" className="font-mono">{color}</span>
              </label>
            </div>
          </div>
          <div>
            <span className="label" id="bg-style">{t.style}</span>
            <div role="radiogroup" aria-labelledby="bg-style" className="grid grid-cols-2 gap-2">
              {styles.map((st) => (
                <button key={st} type="button" role="radio" aria-checked={style === st} title={st} onClick={() => setStyle(st)} className={cn(tile(style === st), "min-h-14 gap-1 p-2")}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={styleUri(st)} alt="" className="h-auto max-w-full" />
                  <span className="text-[11px] text-text-tertiary" dir="ltr">{st}</span>
                </button>
              ))}
            </div>
          </div>
          <div>
            <span className="label" id="bg-icon">{t.icon}</span>
            <div role="radiogroup" aria-labelledby="bg-icon" className="grid grid-cols-7 gap-1.5 sm:grid-cols-11">
              {[{ id: "none", icon: null as null | (typeof ICONS)[number]["icon"] }, ...ICONS].map((x) => (
                <button key={x.id} type="button" role="radio" aria-checked={iconId === x.id} aria-label={x.id === "none" ? t.noIcon : t[`i_${x.id}`] ?? x.id} title={x.id === "none" ? t.noIcon : t[`i_${x.id}`] ?? x.id} onClick={() => setIconId(x.id)} className={cn(tile(iconId === x.id), "aspect-square text-text-secondary")}>
                  {x.icon ? <x.icon size={17} /> : <span className="text-xs">-</span>}
                </button>
              ))}
            </div>
            {iconDef && !iconDef.shields && <p className="mt-1.5 text-xs text-text-tertiary">{t.iconNote}</p>}
          </div>
          <MoreOptions c={c} className="border-t border-border pt-3">
            <div className="grid w-full gap-4 sm:grid-cols-2">
              <ColorField id="bg-lc" label={t.labelColor} value={labelColor} set={setLabelColor} />
              <Field label={t.link} htmlFor="bg-link" hint={t.linkHint}>
                <input id="bg-link" className="field font-mono text-[13px]" dir="ltr" value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://" spellCheck={false} />
              </Field>
            </div>
          </MoreOptions>
          <div ref={holder} hidden aria-hidden="true">
            {iconDef && <iconDef.icon size={size} color="#c0ffee" strokeWidth={2} />}
          </div>
        </Panel>
      }
      result={
        <>
          <Panel className="space-y-3">
            <div className="grid min-h-32 place-items-center rounded-xl border border-border bg-[repeating-conic-gradient(var(--color-surface-section)_0_25%,var(--color-surface-card)_0_50%)] bg-[length:16px_16px] p-6" aria-live="polite">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={dataUri} alt={alt} className="h-auto max-w-full" style={{ transform: "scale(1.8)", transformOrigin: "center" }} />
            </div>
            <div className="flex flex-wrap items-center justify-end gap-1.5">
              <DownloadButton data={svg} filename={`${(label || "badge").trim().replace(/[^\w-]+/g, "-").toLowerCase() || "badge"}.svg`} type="image/svg+xml" c={c} label={t.downloadSvg} />
              <CopyButton text={markdown} c={c} variant="primary" size="md" />
            </div>
            <p className="text-xs text-text-tertiary">{t.copyHint}</p>
          </Panel>
          <div className="min-w-0 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Chips label={t.code} showLabel={false} value={outFmt} onChange={setOutFmt} options={outputs.map(([k]) => ({ value: k, label: k === "shields" ? t.shieldsUrl : k }))} />
              <CopyButton text={current[1]} c={c} />
            </div>
            <CodeBox className="max-h-40 whitespace-pre-wrap break-all p-3 text-xs">{current[1]}</CodeBox>
          </div>
        </>
      }
    />
  );
}
