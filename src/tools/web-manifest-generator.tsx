"use client";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Select } from "@/components/ui/Select";
import { Plus, Trash2 } from "@/components/icons";
import { Panel, Segmented, type ToolProps } from "./kit";
import { CodeTabs } from "./_design/w2";
import { ColorField } from "./_design/ui";

type Icon = { src: string; sizes: string; type: string; purpose: string };
const ICONS: Icon[] = [
  { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
  { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
  { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
];
const DISPLAY = ["standalone", "fullscreen", "minimal-ui", "browser"];
const ORIENT = ["any", "portrait", "landscape", "portrait-primary", "landscape-primary", "natural"];
const CATS = ["books", "business", "education", "entertainment", "finance", "fitness", "food", "games", "health", "lifestyle", "medical", "music", "navigation", "news", "personalization", "photo", "politics", "productivity", "security", "shopping", "social", "sports", "travel", "utilities", "weather"];

function Text({ id, label, v, set, ph, hint, mono, max }: { id: string; label: string; v: string; set: (s: string) => void; ph?: string; hint?: string; mono?: boolean; max?: number }) {
  return (
    <div className="min-w-0">
      <label className="label" htmlFor={id}>
        {label}
      </label>
      <input id={id} className={"field" + (mono ? " font-mono" : "")} dir={mono ? "ltr" : "auto"} value={v} onChange={(e) => set(e.target.value)} placeholder={ph} spellCheck={false} />
      {(hint || max) && <p className={"mt-1 text-xs " + (max && v.length > max ? "text-semantic-warning" : "text-text-tertiary")}>{hint}{max ? ` ${v.length}/${max}` : ""}</p>}
    </div>
  );
}

export default function WebManifestGenerator({ t, c }: ToolProps) {
  const [name, setName] = useState("Nifkit Notes");
  const [shortName, setShortName] = useState("Notes");
  const [description, setDescription] = useState("Fast offline notes that stay on your device.");
  const [startUrl, setStartUrl] = useState("/?source=pwa");
  const [scope, setScope] = useState("/");
  const [id, setId] = useState("/");
  const [display, setDisplay] = useState("standalone");
  const [orientation, setOrientation] = useState("any");
  const [theme, setTheme] = useState("#f97316");
  const [bg, setBg] = useState("#ffffff");
  const [lang, setLang] = useState("en");
  const [dir, setDir] = useState<"auto" | "ltr" | "rtl">("auto");
  const [cats, setCats] = useState<string[]>(["productivity"]);
  const [icons, setIcons] = useState<Icon[]>(ICONS);
  const [path, setPath] = useState("/manifest.webmanifest");

  const manifest = useMemo(() => {
    const m: Record<string, unknown> = { name, short_name: shortName, description, id, start_url: startUrl, scope, display, orientation, theme_color: theme, background_color: bg, lang, dir, categories: cats, icons: icons.filter((i) => i.src.trim()).map((i) => ({ src: i.src.trim(), sizes: i.sizes, type: i.type, ...(i.purpose !== "any" ? { purpose: i.purpose } : {}) })) };
    for (const k of Object.keys(m)) if (m[k] === "" || (Array.isArray(m[k]) && !(m[k] as unknown[]).length) || (k === "orientation" && m[k] === "any") || (k === "dir" && m[k] === "auto")) delete m[k];
    return m;
  }, [name, shortName, description, id, startUrl, scope, display, orientation, theme, bg, lang, dir, cats, icons]);
  const json = JSON.stringify(manifest, null, 2);
  const apple = icons.find((i) => i.sizes === "180x180") ?? icons.find((i) => i.purpose !== "maskable");
  const head = `<link rel="manifest" href="${path}">\n<meta name="theme-color" content="${theme}">\n${apple ? `<link rel="apple-touch-icon" href="${apple.src}">\n` : ""}<meta name="apple-mobile-web-app-title" content="${shortName || name}">\n<meta name="mobile-web-app-capable" content="yes">`;

  const issues: string[] = [];
  if (!name.trim() && !shortName.trim()) issues.push(t.needName);
  if (shortName.length > 12) issues.push(t.shortLong);
  if (!icons.some((i) => /(^|\s)(192x192)/.test(i.sizes))) issues.push(t.need192);
  if (!icons.some((i) => /(^|\s)(512x512)/.test(i.sizes))) issues.push(t.need512);
  if (!icons.some((i) => i.purpose.includes("maskable"))) issues.push(t.needMaskable);
  if (!startUrl.trim()) issues.push(t.needStart);
  if (scope && startUrl && startUrl.startsWith("/") && scope.startsWith("/") && !startUrl.startsWith(scope)) issues.push(t.scopeOutside);
  if (display === "browser") issues.push(t.browserDisplay);

  const upd = (i: number, p: Partial<Icon>) => setIcons(icons.map((x, j) => (j === i ? { ...x, ...p } : x)));
  return (
    <div className="space-y-4">
      <div className="grid gap-4 xl:grid-cols-2">
        <div className="min-w-0 space-y-4">
          <Panel className="min-w-0 space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <Text id="wm-name" label={t.name} v={name} set={setName} max={45} />
              <Text id="wm-short" label={t.shortName} v={shortName} set={setShortName} max={12} />
              <div className="sm:col-span-2">
                <Text id="wm-desc" label={t.description} v={description} set={setDescription} />
              </div>
              <Text id="wm-start" label={t.startUrl} v={startUrl} set={setStartUrl} mono />
              <Text id="wm-scope" label={t.scope} v={scope} set={setScope} mono />
              <Text id="wm-id" label={t.id} v={id} set={setId} mono hint={t.idHint} />
              <Text id="wm-lang" label={t.lang} v={lang} set={setLang} mono />
              <Select label={t.display} value={display} onChange={setDisplay} options={DISPLAY.map((d) => ({ value: d, label: d }))} />
              <Select label={t.orientation} value={orientation} onChange={setOrientation} options={ORIENT.map((d) => ({ value: d, label: d }))} />
              <ColorField label={t.themeColor} value={theme} onChange={setTheme} />
              <ColorField label={t.bgColor} value={bg} onChange={setBg} />
            </div>
            <Segmented label={t.dir} showLabel value={dir} onChange={setDir} options={[{ value: "auto", label: t.auto }, { value: "ltr", label: "LTR" }, { value: "rtl", label: "RTL" }]} />
            <div>
              <span className="label">{t.categories}</span>
              <div className="flex flex-wrap gap-1.5">
                {CATS.map((k) => (
                  <button key={k} type="button" aria-pressed={cats.includes(k)} onClick={() => setCats(cats.includes(k) ? cats.filter((x) => x !== k) : [...cats, k])} className={"rounded-lg border px-2 py-1 text-xs transition-colors " + (cats.includes(k) ? "border-brand-primary bg-brand-primary-light text-brand-primary" : "border-border text-text-secondary hover:border-border-hover")}>
                    {k}
                  </button>
                ))}
              </div>
            </div>
          </Panel>
          <Panel className="min-w-0 space-y-3">
            <h2 className="text-sm font-medium text-text-primary">{t.icons}</h2>
            {icons.map((ic, i) => (
              <div key={i} className="grid gap-2 rounded-xl border border-border p-3 sm:grid-cols-[2fr_1fr_1fr_1fr_auto] sm:items-end">
                <Text id={`wm-ic-${i}`} label={t.iconSrc} v={ic.src} set={(src) => upd(i, { src, type: /\.svg$/i.test(src) ? "image/svg+xml" : /\.webp$/i.test(src) ? "image/webp" : /\.ico$/i.test(src) ? "image/x-icon" : "image/png" })} mono />
                <Text id={`wm-is-${i}`} label={t.sizes} v={ic.sizes} set={(sizes) => upd(i, { sizes })} mono />
                <Text id={`wm-it-${i}`} label={t.mime} v={ic.type} set={(type) => upd(i, { type })} mono />
                <Select label={t.purpose} value={ic.purpose} onChange={(purpose) => upd(i, { purpose })} options={["any", "maskable", "monochrome", "any maskable"].map((p) => ({ value: p, label: p }))} />
                <IconButton label={c.remove} variant="ghost" size="sm" onClick={() => setIcons(icons.filter((_, j) => j !== i))}>
                  <Trash2 className="h-4 w-4" />
                </IconButton>
              </div>
            ))}
            <Button type="button" variant="secondary" size="sm" onClick={() => setIcons([...icons, { src: "", sizes: "180x180", type: "image/png", purpose: "any" }])}>
              <Plus className="h-4 w-4" /> {t.addIcon}
            </Button>
          </Panel>
        </div>
        <div className="min-w-0 space-y-4 xl:sticky xl:top-4 xl:self-start">
          <div className="grid grid-cols-2 gap-3">
            <div className="flex aspect-[9/16] max-h-72 flex-col items-center justify-center gap-3 rounded-2xl border border-border p-3" style={{ background: bg }} aria-label={t.splash} role="img">
              <span className="grid h-16 w-16 place-items-center rounded-2xl text-2xl font-bold text-white" style={{ background: theme }}>
                {(shortName || name || "A").trim().charAt(0).toUpperCase()}
              </span>
              <span className="max-w-full truncate text-sm font-medium" style={{ color: pickText(bg) }}>
                {name || shortName}
              </span>
            </div>
            <div className="space-y-2">
              <span className="label">{t.homeIcon}</span>
              <div className="flex w-20 flex-col items-center gap-1">
                <span className="grid h-14 w-14 place-items-center rounded-2xl text-xl font-bold text-white shadow-card" style={{ background: theme }}>
                  {(shortName || name || "A").trim().charAt(0).toUpperCase()}
                </span>
                <span className="w-full truncate text-center text-xs text-text-primary">{shortName || name}</span>
              </div>
              <span className="label mt-3">{t.titleBar}</span>
              <div className="h-6 rounded-md" style={{ background: theme }} />
            </div>
          </div>
          <CodeTabs
            c={c}
            tabs={[
              { id: "json", label: "manifest.webmanifest", code: json, filename: "manifest.webmanifest" },
              { id: "head", label: t.headTags, code: head },
            ]}
          />
          <Text id="wm-path" label={t.path} v={path} set={setPath} mono />
          {issues.length ? (
            <ul className="space-y-1 text-sm text-semantic-warning">
              {issues.map((x, i) => (
                <li key={i}>{x}</li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-semantic-success">{t.installable}</p>
          )}
        </div>
      </div>
    </div>
  );
}

/** Black or white text for a background hex. */
function pickText(hex: string) {
  const h = hex.replace("#", "");
  const v = h.length === 3 ? h.split("").map((x) => x + x).join("") : h;
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(v.slice(i, i + 2), 16) || 0);
  return 0.299 * r + 0.587 * g + 0.114 * b > 150 ? "#111827" : "#ffffff";
}
