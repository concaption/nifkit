"use client";
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { Slider } from "@/components/ui/Slider";
import { ErrorText, FileDrop, PaneHeader, Segmented, Stat, Stats, formatBytes, fmt, type ToolProps } from "./kit";
import { CodeOut, ColorField } from "./_design/ui";
import { WEIGHT_NAMES, readFont, type FontInfo } from "./_design/b-font";

type Tab = "specimen" | "waterfall" | "glyphs" | "info";
let n = 0;
const RANGES: [string, number, number][] = [
  ["basicLatin", 0x20, 0x7e],
  ["latin1", 0xa0, 0xff],
  ["latinExtA", 0x100, 0x17f],
  ["greek", 0x370, 0x3ff],
  ["cyrillic", 0x400, 0x4ff],
  ["arabic", 0x600, 0x6ff],
  ["punctuation", 0x2000, 0x206f],
  ["currency", 0x20a0, 0x20bf],
  ["arrows", 0x2190, 0x21ff],
  ["math", 0x2200, 0x22ff],
];
const PAGE = 512;

export default function FontInspector({ t, c }: ToolProps) {
  const [file, setFile] = useState<File | null>(null);
  const [family, setFamily] = useState("");
  const [info, setInfo] = useState<FontInfo | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("specimen");
  const [text, setText] = useState("");
  const [size, setSize] = useState(48);
  const [lh, setLh] = useState(1.3);
  const [color, setColor] = useState("#111111");
  const [axes, setAxes] = useState<Record<string, number>>({});
  const [range, setRange] = useState("all");
  const [limit, setLimit] = useState(PAGE);
  const [glyph, setGlyph] = useState<number | null>(null);

  useEffect(() => {
    if (!file) return;
    let live = true;
    let face: FontFace | null = null;
    setErr(null);
    setInfo(null);
    (async () => {
      const buf = await file.arrayBuffer();
      const fam = `tk-font-${++n}`;
      face = new FontFace(fam, buf);
      await face.load();
      document.fonts.add(face);
      if (!live) return;
      setFamily(fam);
      try {
        const i = await readFont(buf);
        if (!live) return;
        setInfo(i);
        setAxes(Object.fromEntries(i.axes.map((a) => [a.tag, a.def])));
      } catch {
        setInfo(null);
      }
    })().catch(() => live && setErr(t.loadFail));
    return () => {
      live = false;
      if (face) document.fonts.delete(face);
    };
  }, [file, t.loadFail]);

  const style = {
    fontFamily: family ? `"${family}", ${"system-ui"}` : undefined,
    color,
    fontVariationSettings: Object.keys(axes).length ? Object.entries(axes).map(([k, v]) => `"${k}" ${v}`).join(", ") : undefined,
  };
  const sample = text || t.sample;
  const glyphs = useMemo(() => {
    let cps: number[];
    if (range !== "all") {
      const r = RANGES.find((x) => x[0] === range)!;
      cps = [];
      for (let i = r[1]; i <= r[2]; i++) cps.push(i);
      if (info?.codepoints) {
        const s = new Set(info.codepoints);
        cps = cps.filter((x) => s.has(x));
      }
    } else if (info?.codepoints) cps = info.codepoints;
    else {
      cps = [];
      for (let i = 0x20; i <= 0x17f; i++) if (i < 0x7f || i >= 0xa0) cps.push(i);
    }
    return cps;
  }, [info, range]);
  const name = (id: number) => info?.names[id];
  const familyName = name(16) || name(1) || file?.name || "";
  const css = file
    ? `@font-face {\n  font-family: "${familyName}";\n  src: url("${file.name}") format("${/\.woff2$/i.test(file.name) ? "woff2" : /\.woff$/i.test(file.name) ? "woff" : /\.otf$/i.test(file.name) ? "opentype" : "truetype"}");\n  font-weight: ${info?.axes.find((a) => a.tag === "wght") ? `${info.axes.find((a) => a.tag === "wght")!.min} ${info.axes.find((a) => a.tag === "wght")!.max}` : (info?.weightClass ?? 400)};\n  font-style: ${info?.italicAngle ? "italic" : "normal"};\n  font-display: swap;\n}`
    : "";
  const fsType = info?.fsType ?? 0;
  const embed = fsType & 2 ? t.embedRestricted : fsType & 4 ? t.embedPreview : fsType & 8 ? t.embedEditable : t.embedInstallable;

  return (
    <div className="space-y-4">
      {!file ? (
        <FileDrop accept=".ttf,.otf,.woff,.woff2,font/*" c={c} hint={t.dropHint} onFiles={(f) => (setFile(f[0]), setLimit(PAGE), setGlyph(null))} />
      ) : (
        <>
          <div className="panel flex flex-wrap items-center gap-3">
            <div className="min-w-0 flex-1">
              <p className="truncate text-base font-semibold text-text-primary" dir="auto">
                {familyName} {name(2) ? <span className="font-normal text-text-secondary">{name(17) || name(2)}</span> : null}
              </p>
              <p className="truncate text-xs text-text-tertiary">
                {file.name} · {formatBytes(file.size)} {info ? `· ${info.format}` : ""}
              </p>
            </div>
            <Button type="button" variant="secondary" onClick={() => (setFile(null), setFamily(""), setInfo(null))}>
              {c.change}
            </Button>
          </div>
          <ErrorText msg={err} />
          {family && (
            <>
              <Segmented<Tab>
                label={t.view}
                value={tab}
                onChange={setTab}
                options={[
                  { value: "specimen", label: t.specimen },
                  { value: "waterfall", label: t.waterfall },
                  { value: "glyphs", label: t.glyphs },
                  { value: "info", label: t.details },
                ]}
              />
              {(tab === "specimen" || tab === "waterfall") && (
                <div className="panel flex flex-wrap items-end gap-4">
                  {tab === "specimen" && (
                    <div className="min-w-44 flex-1">
                      <Slider label={t.size} value={size} onChange={setSize} min={8} max={200} showValue formatValue={(v) => `${v}px`} thumbLabel={t.size} />
                    </div>
                  )}
                  {tab === "specimen" && (
                    <div className="min-w-44 flex-1">
                      <Slider label={t.lineHeight} value={lh} onChange={setLh} min={0.8} max={2.5} step={0.05} showValue formatValue={(v) => v.toFixed(2)} thumbLabel={t.lineHeight} />
                    </div>
                  )}
                  <ColorField className="w-52" label={t.color} value={color} onChange={setColor} />
                  {info?.axes.map((a) => (
                    <div key={a.tag} className="min-w-44 flex-1">
                      <Slider
                        label={`${t["axis_" + a.tag] ?? a.tag} (${a.tag})`}
                        value={axes[a.tag] ?? a.def}
                        onChange={(v) => setAxes((p) => ({ ...p, [a.tag]: v }))}
                        min={a.min}
                        max={a.max}
                        step={a.max - a.min > 20 ? 1 : 0.1}
                        showValue
                        thumbLabel={a.tag}
                      />
                    </div>
                  ))}
                </div>
              )}
              {(tab === "specimen" || tab === "waterfall") && (
                <div>
                  <PaneHeader label={t.customText} htmlFor="fi-text" />
                  <input id="fi-text" className="field" dir="auto" value={text} placeholder={t.sample} onChange={(e) => setText(e.target.value)} />
                </div>
              )}
              {tab === "specimen" && (
                <div className="panel space-y-6 overflow-hidden" style={style}>
                  <p dir="auto" className="break-words" style={{ fontSize: size, lineHeight: lh }}>
                    {sample}
                  </p>
                  <p dir="auto" className="break-words" style={{ fontSize: Math.max(12, size / 2.5), lineHeight: lh }}>
                    ABCDEFGHIJKLMNOPQRSTUVWXYZ
                    <br />
                    abcdefghijklmnopqrstuvwxyz
                    <br />
                    0123456789 !?&amp;@#%()[]{}
                  </p>
                  <p dir="auto" style={{ fontSize: 16, lineHeight: 1.6 }}>
                    {t.paragraph}
                  </p>
                </div>
              )}
              {tab === "waterfall" && (
                <div className="panel space-y-3 overflow-hidden" style={style}>
                  {[12, 14, 16, 18, 21, 24, 32, 40, 48, 64, 80, 96].map((s) => (
                    <div key={s} className="flex items-baseline gap-3 border-b border-border pb-2 last:border-0">
                      <span className="w-12 shrink-0 font-sans text-xs tabular-nums text-text-tertiary">{s}px</span>
                      <span dir="auto" className="min-w-0 truncate" style={{ fontSize: s, lineHeight: 1.2 }}>
                        {sample}
                      </span>
                    </div>
                  ))}
                </div>
              )}
              {tab === "glyphs" && (
                <div className="space-y-3">
                  <div className="panel flex flex-wrap items-end gap-4">
                    <Select
                      label={t.range}
                      value={range}
                      onChange={(v) => (setRange(v), setLimit(PAGE))}
                      containerClassName="w-60"
                      options={[{ value: "all", label: info?.codepoints ? fmt(t.allGlyphs, { n: info.codepoints.length }) : t.commonGlyphs }, ...RANGES.map(([k]) => ({ value: k, label: t["r_" + k] ?? k }))]}
                    />
                    {!info?.codepoints && <p className="text-xs text-text-tertiary">{t.noCmap}</p>}
                  </div>
                  {glyph !== null && (
                    <div className="panel flex flex-wrap items-center gap-6">
                      <span className="text-[120px] leading-none" style={style}>
                        {String.fromCodePoint(glyph)}
                      </span>
                      <div className="space-y-1 font-mono text-sm" dir="ltr">
                        <p>U+{glyph.toString(16).toUpperCase().padStart(4, "0")}</p>
                        <p>&amp;#{glyph};</p>
                        <p>\{glyph.toString(16)}</p>
                      </div>
                    </div>
                  )}
                  <div className="grid grid-cols-[repeat(auto-fill,minmax(52px,1fr))] gap-1.5">
                    {glyphs.slice(0, limit).map((cp) => (
                      <button
                        key={cp}
                        type="button"
                        onClick={() => setGlyph(cp)}
                        title={`U+${cp.toString(16).toUpperCase().padStart(4, "0")}`}
                        className={`flex aspect-square items-center justify-center rounded-lg border text-2xl hover:border-border-hover ${glyph === cp ? "border-brand-primary bg-brand-primary-light" : "border-border bg-surface-card"}`}
                        style={{ fontFamily: style.fontFamily, fontVariationSettings: style.fontVariationSettings }}
                      >
                        {String.fromCodePoint(cp)}
                      </button>
                    ))}
                  </div>
                  {glyphs.length > limit && (
                    <Button type="button" variant="secondary" onClick={() => setLimit((l) => l + PAGE * 2)}>
                      {fmt(t.showMore, { n: glyphs.length - limit })}
                    </Button>
                  )}
                </div>
              )}
              {tab === "info" && (
                <div className="space-y-4">
                  {info?.format === "WOFF2" && <p className="rounded-xl border border-border bg-surface-section p-3 text-sm text-text-secondary">{t.woff2}</p>}
                  <Stats>
                    <Stat label={t.format} value={info?.format ?? "-"} />
                    <Stat label={t.glyphCount} value={info?.numGlyphs ?? "-"} />
                    <Stat label={t.unitsPerEm} value={info?.unitsPerEm ?? "-"} />
                    <Stat label={t.weight} value={info?.weightClass ? `${info.weightClass} ${WEIGHT_NAMES[info.weightClass] ?? ""}` : "-"} />
                    <Stat label={t.italicAngle} value={info?.italicAngle !== undefined ? `${info.italicAngle}°` : "-"} />
                    <Stat label={t.variable} value={info?.axes.length ? info.axes.map((a) => a.tag).join(", ") : t.no} />
                    <Stat label={t.characters} value={info?.codepoints?.length ?? "-"} />
                    <Stat label={t.embedding} value={info?.fsType !== undefined ? embed : "-"} />
                  </Stats>
                  {info && Object.keys(info.names).length > 0 && (
                    <div className="panel overflow-auto">
                      <table className="w-full text-sm">
                        <tbody>
                          {[0, 1, 2, 4, 5, 6, 7, 8, 9, 11, 12, 13, 14, 16, 17]
                            .filter((id) => info.names[id])
                            .map((id) => (
                              <tr key={id} className="border-t border-border first:border-0">
                                <td className="whitespace-nowrap py-2 pe-4 align-top text-text-secondary">{t["n" + id] ?? `#${id}`}</td>
                                <td className="break-words py-2 text-text-primary" dir="auto">
                                  {info.names[id]}
                                </td>
                              </tr>
                            ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                  {info && info.tables.length > 0 && (
                    <p className="font-mono text-xs text-text-tertiary" dir="ltr">
                      {t.tables}: {info.tables.join(" ")}
                    </p>
                  )}
                  <CodeOut code={css} c={c} label="@font-face" />
                </div>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}
