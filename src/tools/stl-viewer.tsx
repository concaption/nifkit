"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Columns2, Download, Link2, RotateCw } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { cn } from "@/lib/utils";
import { baseName, Check, copyText, download, ErrorText, FileDrop, fmt, formatBytes, Stat, Stats, type ToolProps } from "./kit";
import { SettingsCard, SettingsGroup } from "./kit-layout";
import { areaText, lengthFormatter, toViewOptions, UNITS, VIEW_ALLOWED, VIEW_DEFAULTS, ViewControls, volumeText } from "./_kit-3d/controls";
import { exportModel, OUT_FORMATS, type OutFormat } from "./_kit-3d/export";
import { acceptFor, analyzeInWorker, formats, loadModel, type LoadedModel } from "./_kit-3d/formats";
import { useHashState } from "./_kit-3d/hash-state";
import { BEDS, DEFAULT_FDM, fdmUsedVolume, grams, MATERIALS } from "./_kit-3d/materials";
import { flipPart, MM_PER, num, partVolumeArea, rotateQuarter } from "./_kit-3d/math";
import { sampleStlFile } from "./_kit-3d/sample";
import type { Unit } from "./_kit-3d/types";
import { Viewer3D, type ViewerHandle } from "./_kit-3d/Viewer3D";
import type { ViewerEngine } from "./_kit-3d/engine";

const DEFAULTS = { ...VIEW_DEFAULTS, unit: "auto", bed: "none", cmp: false, sync: true };
const ALLOWED = { ...VIEW_ALLOWED, unit: ["auto", ...UNITS], bed: ["none", ...BEDS.map((b) => b.id)] };

function errText(t: Record<string, string>, e: unknown) {
  const m = e instanceof Error ? e.message : "";
  return m === "unsupported" ? t.errUnsupported : m === "no-geometry" ? t.errEmpty : m === "draco" ? t.errDraco : t.errParse;
}

function useSlot(t: Record<string, string>) {
  const [m, setM] = useState<LoadedModel | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const load = useCallback(
    async (files: File[]) => {
      setBusy(true);
      setErr("");
      try {
        setM(await loadModel(files));
      } catch (e) {
        setErr(errText(t, e));
      } finally {
        setBusy(false);
      }
    },
    [t],
  );
  return { m, setM, busy, err, load };
}

export default function StlViewer({ t, c }: ToolProps) {
  const [v, patch, reset] = useHashState(DEFAULTS, ALLOWED);
  const A = useSlot(t);
  const B = useSlot(t);
  const [measure, setMeasure] = useState(false);
  const [dist, setDist] = useState<number | null>(null);
  const [exporting, setExporting] = useState<OutFormat | null>(null);
  const [linkCopied, setLinkCopied] = useState(false);
  const va = useRef<ViewerHandle>(null);
  const engines = useRef<(ViewerEngine | null)[]>([null, null]);
  const accept = useMemo(() => acceptFor(), []);
  const loadA = A.load, loadB = B.load;

  // Something to look at on arrival (once), and a second model the first time compare opens.
  const seeded = useRef({ a: false, b: false });
  useEffect(() => {
    if (seeded.current.a) return;
    seeded.current.a = true;
    loadA([sampleStlFile("knot")]);
  }, [loadA]);
  useEffect(() => {
    if (!v.cmp || seeded.current.b || B.m) return;
    seeded.current.b = true;
    loadB([sampleStlFile("vase")]);
  }, [v.cmp, B.m, loadB]);

  const unitOf = (m: LoadedModel | null): Unit => (v.unit !== "auto" ? (v.unit as Unit) : (m?.data.unit ?? "mm"));
  const unitA = unitOf(A.m);
  const bed = BEDS.find((b) => b.id === v.bed);
  const bedInUnit = bed ? (bed.size.map((s) => s / MM_PER[unitA]) as [number, number, number]) : null;

  const optsFor = (unit: Unit) => toViewOptions(v, { formatLength: lengthFormatter(unit), measure, bed: bedInUnit });
  const optsA = useMemo(() => optsFor(unitA), [v, unitA, measure, bedInUnit?.join()]); // eslint-disable-line react-hooks/exhaustive-deps
  const unitB = unitOf(B.m);
  const optsB = useMemo(() => optsFor(unitB), [v, unitB, measure, bedInUnit?.join()]); // eslint-disable-line react-hooks/exhaustive-deps

  const modelA = useMemo(() => (A.m ? { data: A.m.data, display: A.m.display } : null), [A.m]);
  const modelB = useMemo(() => (B.m ? { data: B.m.data, display: B.m.display } : null), [B.m]);

  const rotate = async (axis: "x" | "y" | "z") => {
    const m = A.m;
    if (!m) return;
    if (m.display) (await import("./_kit-3d/engine")).rotateDisplay(m.display, axis);
    const data = rotateQuarter(m.data, axis);
    A.setM({ ...m, data, stats: await analyzeInWorker(data) });
  };

  const inverted = A.m ? A.m.data.parts.some((p) => p.kind !== "points" && partVolumeArea(p).volume < 0) : false;
  const flip = async () => {
    const m = A.m;
    if (!m) return;
    const data = { ...m.data, parts: m.data.parts.map((p) => (p.kind !== "points" && partVolumeArea(p).volume < 0 ? flipPart(p) : p)) };
    A.setM({ ...m, data, display: undefined, stats: await analyzeInWorker(data) });
  };

  const doExport = async (f: OutFormat) => {
    if (!A.m) return;
    setExporting(f);
    try {
      const { blob, filename } = await exportModel(A.m.data, f, unitA, baseName(A.m.name));
      download(blob, filename);
    } finally {
      setExporting(null);
    }
  };

  const shot = async () => {
    const b = await va.current?.screenshot();
    if (b) download(b, `${A.m ? baseName(A.m.name) : "model"}.png`, "image/png");
  };

  const syncCam = (from: number) => (pos: [number, number, number], target: [number, number, number]) => {
    if (!v.sync) return;
    engines.current[1 - from]?.setCamera(pos, target);
  };

  const fmtLen = lengthFormatter(unitA);
  const points = A.m ? A.m.data.parts.every((p) => p.kind === "points") : false;
  const s = A.m?.stats;
  const volMm3 = s ? s.volume * MM_PER[unitA] ** 3 : 0;
  const areaMm2 = s ? s.area * MM_PER[unitA] ** 2 : 0;
  const fits = s && bedInUnit ? s.size.every((d, i) => d <= bedInUnit[i] + 1e-9) : null;
  const unitOptions = [{ value: "auto", label: fmt(t.unitAuto, { unit: A.m?.data.unit ?? "mm" }) }, ...UNITS.map((u) => ({ value: u, label: t[`unit_${u}`] }))];

  const caption = (m: LoadedModel | null) =>
    m && (
      <span className="inline-flex max-w-full items-center gap-2 truncate rounded-md border border-border bg-surface-card/90 px-2 py-1 text-xs text-text-secondary" dir="auto">
        <span className="truncate font-medium text-text-primary">{m.name}</span>
        <span dir="ltr">{formats().find((f) => f.id === m.format)?.label}</span>
        <span dir="ltr">{formatBytes(m.bytes)}</span>
      </span>
    );

  const watertightText = (st: NonNullable<typeof s>) => {
    const ck = st.check;
    if (!ck) return "-";
    if (ck.watertight) return t.yes;
    const bits = [ck.openEdges && fmt(t.openEdges, { n: ck.openEdges }), ck.nonManifoldEdges && fmt(t.nonManifold, { n: ck.nonManifoldEdges }), ck.flippedEdges && fmt(t.flipped, { n: ck.flippedEdges })].filter(Boolean);
    return `${t.no}: ${bits.join(", ")}`;
  };

  return (
    <div className="space-y-4">
      <FileDrop accept={accept} multiple onFiles={A.load} c={c} compact hint={t.dropHint} sample={() => [sampleStlFile("knot")]} />
      {A.err && <ErrorText msg={A.err} variant="panel" />}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="min-w-0 space-y-3">
          <div className={cn("grid gap-3", v.cmp && "md:grid-cols-2")}>
            <Viewer3D
              ref={va}
              model={modelA}
              options={optsA}
              t={t}
              className="h-[58vh] max-h-[640px] min-h-80"
              onMeasure={setDist}
              onToggleMeasure={() => {
                setMeasure((x) => !x);
                setDist(null);
              }}
              onScreenshot={shot}
              onReady={(e) => (engines.current[0] = e)}
              onCamera={syncCam(0)}
              caption={caption(A.m)}
            />
            {v.cmp && (
              <div className="space-y-3">
                <Viewer3D model={modelB} options={optsB} t={t} className="h-[58vh] max-h-[640px] min-h-80" onReady={(e) => (engines.current[1] = e)} onCamera={syncCam(1)} caption={caption(B.m)} label={t.compareLabel} />
                <FileDrop accept={accept} multiple onFiles={B.load} c={c} compact hint={t.compareDrop} />
                {B.err && <ErrorText msg={B.err} />}
              </div>
            )}
          </div>
          <p className="text-[13px] text-text-secondary" aria-live="polite">
            {measure ? (dist !== null ? fmt(t.measureResult, { d: fmtLen(dist) }) : t.measureHint) : A.busy ? c.processing : t.orbitHint}
          </p>
        </div>

        <SettingsCard title={c.settings} changed={JSON.stringify(v) !== JSON.stringify(DEFAULTS)} onReset={reset} resetLabel={c.reset}>
          <SettingsGroup label={t.gView}>
            <ViewControls v={v} patch={patch} t={t} />
          </SettingsGroup>
          <SettingsGroup label={t.gModel}>
            <Select label={t.units} size="sm" value={v.unit} onChange={(unit) => patch({ unit })} options={unitOptions} />
            <Select label={t.bed} size="sm" value={v.bed} onChange={(bed) => patch({ bed })} options={[{ value: "none", label: t.bedNone }, ...BEDS.map((b) => ({ value: b.id, label: `${b.size.join(" x ")} mm${b.id.startsWith("resin") ? ` (${t.resin})` : ""}` }))]} />
            <div>
              <p className="label mb-1.5">{t.rotate}</p>
              <div className="flex flex-wrap gap-2">
                {(["x", "y", "z"] as const).map((ax) => (
                  <Button key={ax} size="sm" variant="secondary" onClick={() => rotate(ax)} disabled={!A.m} className="gap-1.5">
                    <RotateCw size={14} aria-hidden="true" />
                    {ax.toUpperCase()} 90°
                  </Button>
                ))}
              </div>
            </div>
            {inverted && (
              <Button size="sm" variant="secondary" onClick={flip}>
                {t.flipFaces}
              </Button>
            )}
          </SettingsGroup>
          <SettingsGroup label={t.gCompare}>
            <Button size="sm" variant={v.cmp ? "primary" : "secondary"} className="gap-1.5" aria-pressed={v.cmp} onClick={() => patch({ cmp: !v.cmp })}>
              <Columns2 size={15} aria-hidden="true" />
              {v.cmp ? t.compareOff : t.compareOn}
            </Button>
            {v.cmp && <Check label={t.syncCamera} v={v.sync} set={(sync) => patch({ sync })} />}
          </SettingsGroup>
          <Button
            size="sm"
            variant="ghost"
            className="gap-1.5"
            onClick={async () => {
              await copyText(window.location.href);
              setLinkCopied(true);
              setTimeout(() => setLinkCopied(false), 1500);
            }}
          >
            <Link2 size={15} aria-hidden="true" />
            {linkCopied ? c.copied : t.copyLink}
          </Button>
        </SettingsCard>
      </div>

      {s && !points && (
        <section aria-labelledby="stl-print" className="space-y-3">
          <h2 id="stl-print" className="text-sm font-semibold text-text-primary">
            {t.printability}
          </h2>
          <Stats>
            <Stat label={t.size} value={<span dir="ltr">{s.size.map((d) => num(d, 2)).join(" x ")}</span>} hint={unitA} />
            <Stat label={t.volume} value={<span dir="ltr">{volumeText(s.volume, unitA)}</span>} hint={s.check?.watertight ? undefined : t.volumeOpen} />
            <Stat label={t.area} value={<span dir="ltr">{areaText(s.area, unitA)}</span>} />
            <Stat label={t.triangles} value={s.triangles.toLocaleString()} hint={fmt(t.partsHint, { n: s.parts, v: s.vertices.toLocaleString() })} />
            <Stat label={t.watertight} value={<span className={s.check?.watertight ? "text-semantic-success" : "text-semantic-warning"}>{watertightText(s)}</span>} hint={s.check ? fmt(t.shells, { n: s.check.shells }) : undefined} />
            {fits !== null && <Stat label={t.bedFit} value={<span className={fits ? "text-semantic-success" : "text-semantic-error"}>{fits ? t.fits : t.tooBig}</span>} hint={bed?.size.join(" x ") + " mm"} />}
          </Stats>
          <div className="panel overflow-x-auto">
            <table className="w-full min-w-[420px] text-sm">
              <caption className="pb-2 text-start text-[13px] text-text-secondary">{fmt(t.weightCaption, { infill: DEFAULT_FDM.infill, walls: DEFAULT_FDM.walls })}</caption>
              <thead>
                <tr className="text-start text-xs text-text-tertiary">
                  <th className="py-1.5 text-start font-medium">{t.material}</th>
                  <th className="py-1.5 text-end font-medium">{t.solid}</th>
                  <th className="py-1.5 text-end font-medium">{t.typicalPrint}</th>
                </tr>
              </thead>
              <tbody>
                {MATERIALS.filter((m) => ["pla", "petg", "abs", "tpu", "nylon", "resin"].includes(m.id)).map((m) => (
                  <tr key={m.id} className="border-t border-border">
                    <td className="py-1.5 text-text-primary">
                      {m.id === "resin" ? t.resinStandard : m.label} <span className="text-xs text-text-tertiary" dir="ltr">{m.density} g/cm³</span>
                    </td>
                    <td className="py-1.5 text-end tabular-nums" dir="ltr">
                      {num(grams(volMm3, m.density), 1)} g
                    </td>
                    <td className="py-1.5 text-end tabular-nums" dir="ltr">
                      {m.kind === "resin" ? "-" : `${num(grams(fdmUsedVolume(volMm3, areaMm2), m.density), 1)} g`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {s && points && (
        <Stats>
          <Stat label={t.points} value={s.vertices.toLocaleString()} />
          <Stat label={t.size} value={<span dir="ltr">{s.size.map((d) => num(d, 2)).join(" x ")}</span>} hint={unitA} />
        </Stats>
      )}

      {v.cmp && A.m && B.m && (
        <div className="panel overflow-x-auto">
          <table className="w-full min-w-[420px] text-sm">
            <caption className="pb-2 text-start text-sm font-semibold text-text-primary">{t.compareTable}</caption>
            <thead>
              <tr className="text-xs text-text-tertiary">
                <th className="py-1.5 text-start font-medium" />
                <th className="py-1.5 text-end font-medium" dir="auto">{A.m.name}</th>
                <th className="py-1.5 text-end font-medium" dir="auto">{B.m.name}</th>
                <th className="py-1.5 text-end font-medium">{t.difference}</th>
              </tr>
            </thead>
            <tbody>
              {(
                [
                  [t.volume, A.m.stats.volume * MM_PER[unitA] ** 3 / 1000, B.m.stats.volume * MM_PER[unitB] ** 3 / 1000, "cm³"],
                  [t.area, A.m.stats.area * MM_PER[unitA] ** 2 / 100, B.m.stats.area * MM_PER[unitB] ** 2 / 100, "cm²"],
                  [t.width, A.m.stats.size[0] * MM_PER[unitA], B.m.stats.size[0] * MM_PER[unitB], "mm"],
                  [t.depth, A.m.stats.size[1] * MM_PER[unitA], B.m.stats.size[1] * MM_PER[unitB], "mm"],
                  [t.height, A.m.stats.size[2] * MM_PER[unitA], B.m.stats.size[2] * MM_PER[unitB], "mm"],
                  [t.triangles, A.m.stats.triangles, B.m.stats.triangles, ""],
                ] as [string, number, number, string][]
              ).map(([label, x, y, u]) => (
                <tr key={label} className="border-t border-border">
                  <td className="py-1.5 text-text-secondary">{label}</td>
                  <td className="py-1.5 text-end tabular-nums" dir="ltr">
                    {num(x, 2)} {u}
                  </td>
                  <td className="py-1.5 text-end tabular-nums" dir="ltr">
                    {num(y, 2)} {u}
                  </td>
                  <td className="py-1.5 text-end tabular-nums" dir="ltr">
                    {x ? `${y - x >= 0 ? "+" : ""}${num(((y - x) / x) * 100, 1)}%` : "-"}
                  </td>
                </tr>
              ))}
              <tr className="border-t border-border">
                <td className="py-1.5 text-text-secondary">{t.watertight}</td>
                <td className="py-1.5 text-end">{A.m.stats.check?.watertight ? t.yes : t.no}</td>
                <td className="py-1.5 text-end">{B.m.stats.check?.watertight ? t.yes : t.no}</td>
                <td />
              </tr>
            </tbody>
          </table>
        </div>
      )}

      {A.m && (
        <section aria-labelledby="stl-export" className="panel space-y-3">
          <h2 id="stl-export" className="text-sm font-semibold text-text-primary">
            {t.exportTitle}
          </h2>
          <div className="flex flex-wrap gap-2">
            {OUT_FORMATS.filter((f) => !points || f.id === "ply" || f.id === "obj").map((f) => (
              <Button key={f.id} variant={f.id === "stl" ? "primary" : "secondary"} size="sm" className="gap-1.5" isLoading={exporting === f.id} onClick={() => doExport(f.id)}>
                <Download size={15} aria-hidden="true" />
                {f.label}
              </Button>
            ))}
          </div>
          <p className="text-xs text-text-tertiary">{t.exportHint}</p>
        </section>
      )}
    </div>
  );
}
