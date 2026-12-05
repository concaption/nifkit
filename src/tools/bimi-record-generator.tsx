"use client";
import { useMemo, useState } from "react";
import { Input } from "@/components/ui/Input";
import { Controls, Field, FileDrop, Panel, PaneHeader, formatBytes, fmt, type ToolProps } from "./kit";
import { CheckList, RecordBox, type Level } from "./_outreach/ui";
import { Button } from "@/components/ui/Button";

type Item = { level: Level; text: string };

function checkSvg(src: string, t: Record<string, string>): { items: Item[]; preview: string | null } {
  const items: Item[] = [];
  const bytes = new TextEncoder().encode(src).length;
  const doc = new DOMParser().parseFromString(src, "image/svg+xml");
  const root = doc.documentElement;
  if (doc.getElementsByTagName("parsererror").length || root.localName !== "svg") {
    return { items: [{ level: "bad", text: t.svgParse }], preview: null };
  }
  const add = (ok: boolean, good: string, bad: string, soft = false) => items.push({ level: ok ? "ok" : soft ? "warn" : "bad", text: ok ? good : bad });
  add(bytes <= 32 * 1024, fmt(t.sizeOk, { size: formatBytes(bytes) }), fmt(t.sizeBad, { size: formatBytes(bytes) }));
  add(root.getAttribute("version") === "1.2", t.versionOk, t.versionBad);
  add(root.getAttribute("baseProfile") === "tiny-ps", t.profileOk, t.profileBad);
  const title = [...root.children].find((e) => e.localName === "title");
  add(!!title?.textContent?.trim(), fmt(t.titleOk, { title: title?.textContent?.trim() ?? "" }), t.titleBad);
  add(!root.hasAttribute("x") && !root.hasAttribute("y"), t.xyOk, t.xyBad);
  const all = [...root.getElementsByTagName("*")];
  const names = (list: string[]) => all.filter((e) => list.includes(e.localName));
  add(!names(["script"]).length, t.scriptOk, t.scriptBad);
  add(!names(["animate", "animateMotion", "animateTransform", "animateColor", "set"]).length, t.animOk, t.animBad);
  add(!names(["image"]).length, t.rasterOk, t.rasterBad);
  add(!names(["foreignObject", "a", "iframe", "video", "audio"]).length, t.interactiveOk, t.interactiveBad);
  const external = all.some((e) => [...e.attributes].some((a) => (a.localName === "href" && !a.value.startsWith("#")) || /url\(\s*['"]?(https?:|\/\/|data:)/i.test(a.value))) || /@import|url\(\s*['"]?https?:/i.test(src);
  add(!external, t.externalOk, t.externalBad);
  add(!all.some((e) => [...e.attributes].some((a) => /^on/i.test(a.localName))), t.eventsOk, t.eventsBad);
  const vb = (root.getAttribute("viewBox") ?? "").trim().split(/[\s,]+/).map(Number);
  if (vb.length === 4 && vb.every((n) => !Number.isNaN(n))) add(Math.abs(vb[2] - vb[3]) < 0.01, t.squareOk, fmt(t.squareBad, { w: vb[2], h: vb[3] }), true);
  else items.push({ level: "warn", text: t.noViewBox });
  const hasBg = all.slice(0, 3).some((e) => (e.localName === "rect" || e.localName === "circle" || e.localName === "path") && e.getAttribute("fill") && e.getAttribute("fill") !== "none");
  items.push({ level: hasBg ? "ok" : "info", text: hasBg ? t.bgOk : t.bgHint });
  const safe = items.some((i) => i.text === t.scriptBad || i.text === t.eventsBad || i.text === t.externalBad) ? null : `data:image/svg+xml;charset=utf-8,${encodeURIComponent(src)}`;
  return { items, preview: safe };
}

export default function BimiRecordGenerator({ t, c }: ToolProps) {
  const [svg, setSvg] = useState("");
  const [domain, setDomain] = useState("example.com");
  const [selector, setSelector] = useState("default");
  const [logo, setLogo] = useState("https://example.com/bimi/logo.svg");
  const [vmc, setVmc] = useState("");
  const [file, setFile] = useState<{ name: string; size: number } | null>(null);

  const d = domain.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "") || "example.com";
  const sel = selector.trim().toLowerCase() || "default";
  const value = `v=BIMI1; l=${logo.trim()}; a=${vmc.trim()};`;

  const urlChecks: Item[] = [];
  const isHttps = (u: string) => /^https:\/\/[^\s/]+\.[^\s/]+\/\S*$/i.test(u);
  if (!logo.trim()) urlChecks.push({ level: "bad", text: t.logoMissing });
  else if (!isHttps(logo.trim())) urlChecks.push({ level: "bad", text: t.logoHttps });
  else if (!/\.svg(\?.*)?$/i.test(logo.trim())) urlChecks.push({ level: "warn", text: t.logoSvg });
  else urlChecks.push({ level: "ok", text: t.logoOk });
  if (!vmc.trim()) urlChecks.push({ level: "warn", text: t.noVmc });
  else if (!isHttps(vmc.trim())) urlChecks.push({ level: "bad", text: t.vmcHttps });
  else if (!/\.pem(\?.*)?$/i.test(vmc.trim())) urlChecks.push({ level: "warn", text: t.vmcPem });
  else urlChecks.push({ level: "ok", text: t.vmcOk });
  urlChecks.push({ level: "info", text: t.dmarcReq });

  const svgResult = useMemo(() => (svg.trim() ? checkSvg(svg, t) : null), [svg, t]);

  return (
    <div className="space-y-4">
      <Controls>
        <Field label={t.domain} className="w-full sm:w-52">
          <Input value={domain} onChange={(e) => setDomain(e.target.value)} dir="ltr" aria-label={t.domain} />
        </Field>
        <Field label={t.selector} className="w-full sm:w-36">
          <Input value={selector} onChange={(e) => setSelector(e.target.value)} dir="ltr" aria-label={t.selector} />
        </Field>
        <Field label={t.logo} className="w-full lg:flex-1">
          <Input value={logo} onChange={(e) => setLogo(e.target.value)} dir="ltr" type="url" aria-label={t.logo} />
        </Field>
        <Field label={t.vmc} className="w-full lg:flex-1" hint={t.vmcHint}>
          <Input value={vmc} onChange={(e) => setVmc(e.target.value)} dir="ltr" type="url" placeholder="https://example.com/bimi/vmc.pem" aria-label={t.vmc} />
        </Field>
      </Controls>

      <div className="grid gap-4 lg:grid-cols-2">
        <RecordBox c={c} type="TXT" host={`${sel}._bimi.${d}`} value={value} hostLabel={t.host} valueLabel={t.value} />
        <Panel className="space-y-3">
          <h3 className="text-sm font-semibold text-text-primary">{t.checks}</h3>
          <CheckList items={urlChecks} />
        </Panel>
      </div>

      <Panel className="space-y-3">
        <h3 className="text-sm font-semibold text-text-primary">{t.svgTitle}</h3>
        <p className="text-xs text-text-tertiary">{t.svgNote}</p>
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="min-w-0 space-y-3">
            <PaneHeader label={t.svgCode} htmlFor="bimi-svg">
              <Button type="button" size="sm" variant="ghost" disabled={!svg} onClick={() => (setSvg(""), setFile(null))}>
                {c.clear}
              </Button>
            </PaneHeader>
            <textarea id="bimi-svg" className="code-field min-h-40" dir="ltr" spellCheck={false} value={svg} onChange={(e) => setSvg(e.target.value)} placeholder={'<svg version="1.2" baseProfile="tiny-ps" ...>'} />
            <FileDrop
              compact
              accept=".svg,image/svg+xml"
              c={c}
              onFiles={async ([f]) => {
                setFile({ name: f.name, size: f.size });
                setSvg(await f.text());
              }}
            />
            {file && (
              <p className="text-xs text-text-tertiary" dir="auto">
                {file.name} - {formatBytes(file.size)}
              </p>
            )}
          </div>
          <div className="min-w-0 space-y-3">
            {svgResult ? (
              <>
                {svgResult.preview && (
                  <div className="flex flex-wrap items-end gap-4">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={svgResult.preview} alt={t.preview} className="h-24 w-24 rounded-full border border-border bg-surface-section object-contain" />
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={svgResult.preview} alt="" className="h-10 w-10 rounded-full border border-border bg-surface-section object-contain" />
                  </div>
                )}
                <CheckList items={svgResult.items} />
              </>
            ) : (
              <p className="text-sm text-text-tertiary">{t.svgEmpty}</p>
            )}
          </div>
        </div>
      </Panel>
    </div>
  );
}
