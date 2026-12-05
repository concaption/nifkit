"use client";
// Side panels: the properties/effects inspector (right) and the project panel (left: files, markers, history).

import { useEffect, useState, type ReactNode } from "react";
import { Plus, Trash2, X } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Slider } from "@/components/ui/Slider";
import { Switch } from "@/components/ui/Switch";
import { Tabs } from "@/components/ui/Tabs";
import { cn } from "@/lib/utils";
import { fmt, type Common } from "../kit";
import { fmtTime } from "../_media/audio";
import { EFFECTS, defaults, type EffectId, type Params } from "./dsp";
import type { Entry } from "./history";
import { clipEnd, usedSources, type Clip, type Marker, type Project, type Sel, type Track } from "./model";
import type { Source } from "./sources";
import { FrameInput } from "./ui";

type T = Record<string, string>;
export type Tool = EffectId | "insertSilence";

const EFFECT_ORDER: EffectId[] = ["fadeIn", "fadeOut", "gain", "normalize", "compressor", "eq", "gate", "echo", "speed", "pitch", "reverse", "invert", "dc"];

function Head({ title, onClose, closeLabel, children }: { title: string; onClose: () => void; closeLabel: string; children?: ReactNode }) {
  return (
    <div className="flex shrink-0 items-center gap-2 border-b border-border px-3 py-2">
      <h2 className="min-w-0 flex-1 truncate text-xs font-semibold tracking-wide text-text-secondary uppercase">{title}</h2>
      {children}
      <IconButton label={closeLabel} size="sm" onClick={onClose}>
        <X />
      </IconButton>
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-3 border-b border-border px-3 py-3 last:border-b-0">
      <h3 className="text-xs font-semibold text-text-primary">{title}</h3>
      {children}
    </section>
  );
}

export function Inspector(props: {
  t: T;
  p: Project;
  sel: Sel | null;
  setSel: (s: Sel | null) => void;
  clip: Clip | null;
  track: Track | null;
  end: number;
  active: Tool | null;
  setActive: (t: Tool | null) => void;
  busy: boolean;
  playing: boolean;
  onClose: () => void;
  onClip: (patch: Partial<Clip>) => void;
  onTrack: (patch: Partial<Track>, commit: boolean) => void;
  onRun: (t: Tool, prm: Params) => void;
  onPreview: (t: Tool, prm: Params) => void;
  onStopPreview: () => void;
  onSelectAll: () => void;
  onClipAction: (a: "split" | "duplicate" | "delete") => void;
  targetLabel: string;
}) {
  const { t, p, sel, clip, track, active } = props;
  if (active) return <EffectPanel {...props} tool={active} />;
  const r = p.rate;
  const has = p.tracks.length > 0;
  return (
    <>
      <Head title={t.properties} onClose={props.onClose} closeLabel={t.close} />
      <div className="min-h-0 flex-1 overflow-y-auto">
        {!has && <p className="px-3 py-4 text-sm text-text-tertiary">{t.propsEmpty}</p>}
        {has && (
          <Section title={t.selection}>
            {sel && sel.b > sel.a ? (
              <div className="grid grid-cols-2 gap-2">
                <FrameInput label={t.start} value={sel.a} rate={r} max={sel.b} onCommit={(a) => props.setSel({ ...sel, a })} />
                <FrameInput label={t.end} value={sel.b} rate={r} min={sel.a} onCommit={(b) => props.setSel({ ...sel, b })} />
                <FrameInput label={t.length} value={sel.b - sel.a} rate={r} min={1} onCommit={(d) => props.setSel({ ...sel, b: sel.a + d })} />
                <div className="self-end pb-1.5 text-xs text-text-tertiary">{fmt(t.onTracks, { n: sel.tracks.length })}</div>
              </div>
            ) : (
              <div className="space-y-2">
                <p className="text-xs text-text-tertiary">{t.selectHint}</p>
                <Button size="sm" variant="secondary" onClick={props.onSelectAll} disabled={!props.end}>
                  {t.selectAll}
                </Button>
              </div>
            )}
          </Section>
        )}
        {clip && (
          <Section title={t.clip}>
            <Input label={t.clipName} defaultValue={clip.name} key={clip.id + clip.name} onBlur={(e) => e.target.value.trim() && e.target.value !== clip.name && props.onClip({ name: e.target.value.trim() })} onKeyDown={(e) => e.stopPropagation()} dir="auto" />
            <div className="grid grid-cols-2 gap-2">
              <FrameInput label={t.start} value={clip.start} rate={r} onCommit={(start) => props.onClip({ start })} />
              <div>
                <span className="mb-1 block text-xs font-medium text-text-secondary">{t.length}</span>
                <span className="block py-1.5 font-mono text-sm tabular-nums" dir="ltr">
                  {fmtTime(clip.dur / r, 3)}
                </span>
              </div>
              <FrameInput label={t.fadeInLen} value={clip.fadeIn} rate={r} max={clip.dur - clip.fadeOut} onCommit={(fadeIn) => props.onClip({ fadeIn })} />
              <FrameInput label={t.fadeOutLen} value={clip.fadeOut} rate={r} max={clip.dur - clip.fadeIn} onCommit={(fadeOut) => props.onClip({ fadeOut })} />
            </div>
            <LiveSlider label={t.clipGain} value={clip.gain} min={-24} max={24} step={0.5} unit="dB" onCommit={(gain) => props.onClip({ gain })} />
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="secondary" onClick={() => props.onClipAction("split")}>
                {t.split}
              </Button>
              <Button size="sm" variant="secondary" onClick={() => props.onClipAction("duplicate")}>
                {t.duplicate}
              </Button>
              <Button size="sm" variant="ghost" className="text-semantic-error" onClick={() => props.onClipAction("delete")}>
                {t.delete}
              </Button>
            </div>
            <p className="text-xs text-text-tertiary">{fmt(t.clipRange, { a: fmtTime(clip.start / r, 3), b: fmtTime(clipEnd(clip) / r, 3) })}</p>
          </Section>
        )}
        {track && (
          <Section title={fmt(t.trackTitle, { name: track.name })}>
            <LiveSlider label={t.volume} value={track.vol} min={-48} max={12} step={0.5} unit="dB" onChange={(vol) => props.onTrack({ vol }, false)} onCommit={(vol) => props.onTrack({ vol }, true)} />
            <LiveSlider
              label={t.pan}
              value={track.pan}
              min={-1}
              max={1}
              step={0.02}
              format={(v) => (v === 0 ? t.center : `${Math.round(Math.abs(v) * 100)}% ${v < 0 ? t.left : t.right}`)}
              onChange={(pan) => props.onTrack({ pan }, false)}
              onCommit={(pan) => props.onTrack({ pan }, true)}
            />
            <div className="flex flex-wrap gap-4">
              <Switch checked={track.mute} onChange={(mute) => props.onTrack({ mute }, true)} label={t.mute} />
              <Switch checked={track.solo} onChange={(solo) => props.onTrack({ solo }, true)} label={t.solo} />
            </div>
          </Section>
        )}
        {has && (
          <Section title={t.effects}>
            <div className="grid grid-cols-2 gap-1.5">
              {EFFECT_ORDER.map((id) => (
                <button
                  key={id}
                  type="button"
                  disabled={!props.end}
                  onClick={() => props.setActive(id)}
                  className="truncate rounded-lg border border-border bg-surface-card px-2 py-1.5 text-start text-xs text-text-primary hover:border-border-hover hover:bg-surface-section focus-visible:shadow-focus focus-visible:outline-none disabled:opacity-40 touch:min-h-10"
                >
                  {t["fx_" + id]}
                </button>
              ))}
              <button
                type="button"
                onClick={() => props.setActive("insertSilence")}
                className="truncate rounded-lg border border-border bg-surface-card px-2 py-1.5 text-start text-xs text-text-primary hover:border-border-hover hover:bg-surface-section focus-visible:shadow-focus focus-visible:outline-none touch:min-h-10"
              >
                {t.insertSilence}
              </button>
            </div>
          </Section>
        )}
      </div>
    </>
  );
}

/** Slider that shows changes while dragging and commits once at the end. */
function LiveSlider({ label, value, min, max, step, unit, format, onChange, onCommit }: { label: string; value: number; min: number; max: number; step: number; unit?: string; format?: (v: number) => string; onChange?: (v: number) => void; onCommit: (v: number) => void }) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  return (
    <Slider
      label={label}
      value={v}
      min={min}
      max={max}
      step={step}
      showValue
      thumbLabel={label}
      formatValue={(x) => (format ? format(x) : `${x > 0 && min < 0 ? "+" : ""}${Number(x.toFixed(2))}${unit ? ` ${unit}` : ""}`)}
      onChange={(x) => {
        setV(x);
        onChange?.(x);
      }}
      onChangeEnd={onCommit}
    />
  );
}

function EffectPanel(props: Parameters<typeof Inspector>[0] & { tool: Tool }) {
  const { t, tool } = props;
  const spec = tool === "insertSilence" ? [{ key: "seconds", kind: "num" as const, min: 0.01, max: 60, step: 0.01, unit: "s", def: 1 }] : (EFFECTS.find((e) => e.id === tool)?.params ?? []);
  const [prm, setPrm] = useState<Params>(() => (tool === "insertSilence" ? { seconds: props.sel && props.sel.b > props.sel.a ? Number(((props.sel.b - props.sel.a) / props.p.rate).toFixed(2)) : 1 } : defaults(tool)));
  useEffect(() => {
    setPrm(tool === "insertSilence" ? { seconds: 1 } : defaults(tool));
  }, [tool]);
  const name = tool === "insertSilence" ? t.insertSilence : t["fx_" + tool];
  return (
    <>
      <Head title={name} onClose={() => props.setActive(null)} closeLabel={t.close} />
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-3 py-3">
        <p className="text-sm text-text-secondary">{tool === "insertSilence" ? t.fxd_insertSilence : t["fxd_" + tool]}</p>
        <p className="rounded-lg bg-surface-section px-2.5 py-2 text-xs text-text-secondary" dir="auto">
          {tool === "insertSilence" ? t.insertAtHint : props.targetLabel}
        </p>
        {spec.map((s) =>
          s.kind === "num" ? (
            <Slider
              key={s.key}
              label={t["p_" + s.key]}
              thumbLabel={t["p_" + s.key]}
              value={Number(prm[s.key] ?? s.def)}
              min={s.min}
              max={s.max}
              step={s.step}
              showValue
              formatValue={(x) => `${Number(x.toFixed(2))}${s.unit ? (s.unit.startsWith(":") ? s.unit : ` ${s.unit}`) : ""}`}
              onChange={(x) => setPrm((q) => ({ ...q, [s.key]: x }))}
            />
          ) : s.kind === "choice" ? (
            <Select key={s.key} label={t["p_" + s.key]} size="sm" value={String(prm[s.key] ?? s.def)} onChange={(x) => setPrm((q) => ({ ...q, [s.key]: x }))} options={s.options.map((o) => ({ value: o, label: t["curve_" + o] ?? o }))} />
          ) : (
            <Switch key={s.key} checked={Boolean(prm[s.key] ?? s.def)} onChange={(x) => setPrm((q) => ({ ...q, [s.key]: x }))} label={t["p_" + s.key]} />
          ),
        )}
        {tool === "speed" && <p className="text-xs text-text-tertiary">{prm.keepPitch ? t.speedKeepNote : t.speedTapeNote}</p>}
        <div className="flex flex-wrap gap-2 pt-1">
          <Button size="sm" variant="primary" isLoading={props.busy} onClick={() => props.onRun(tool, prm)}>
            {t.apply}
          </Button>
          {tool !== "insertSilence" &&
            (props.playing ? (
              <Button size="sm" variant="secondary" onClick={props.onStopPreview}>
                {t.stopPreview}
              </Button>
            ) : (
              <Button size="sm" variant="secondary" onClick={() => props.onPreview(tool, prm)}>
                {t.preview}
              </Button>
            ))}
          <Button size="sm" variant="ghost" onClick={() => props.setActive(null)}>
            {t.done}
          </Button>
        </div>
        {tool !== "insertSilence" && <p className="text-xs text-text-tertiary">{t.previewNote}</p>}
      </div>
    </>
  );
}

export function ProjectPanel(props: {
  t: T;
  c: Common;
  p: Project;
  sources: Map<string, Source>;
  history: { past: Entry[]; cur: Entry; future: Entry[]; jump: (i: number) => void };
  rate: number;
  onClose: () => void;
  onSeek: (f: number) => void;
  onMarker: (id: string, patch: Partial<Marker>) => void;
  onMarkerDelete: (id: string) => void;
  onAddMarker: () => void;
  onExportLabels: () => void;
  onSourceToTrack: (s: Source) => void;
}) {
  const { t, p, history: hs } = props;
  const [tab, setTab] = useState("files");
  const used = [...usedSources(p)].map((id) => props.sources.get(id)).filter((s): s is Source => !!s);
  const all = [...hs.past, hs.cur, ...hs.future];
  return (
    <>
      <Head title={t.projectPanel} onClose={props.onClose} closeLabel={t.close} />
      <div className="shrink-0 px-2">
        <Tabs
          tabs={[
            { id: "files", label: t.tabFiles },
            { id: "markers", label: t.tabMarkers },
            { id: "history", label: t.tabHistory },
          ]}
          activeTab={tab}
          onChange={setTab}
        />
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-2">
        {tab === "files" && (
          <ul className="space-y-1">
            {!used.length && <li className="px-1 py-2 text-xs text-text-tertiary">{t.noFiles}</li>}
            {used.map((s) => (
              <li key={s.id} className="flex items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-surface-section">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm text-text-primary" dir="auto" title={s.name}>
                    {s.name}
                  </p>
                  <p className="text-xs text-text-tertiary tabular-nums" dir="ltr">
                    {fmtTime(s.len / s.rate, 2)} · {s.ch.length === 1 ? t.mono : t.stereo}
                  </p>
                </div>
                <IconButton label={t.sourceToTrack} size="sm" onClick={() => props.onSourceToTrack(s)}>
                  <Plus />
                </IconButton>
              </li>
            ))}
          </ul>
        )}
        {tab === "markers" && (
          <div className="space-y-2">
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="secondary" className="gap-1" onClick={props.onAddMarker} disabled={!p.tracks.length}>
                <Plus size={13} aria-hidden="true" />
                {t.addMarker}
              </Button>
              <Button size="sm" variant="ghost" onClick={props.onExportLabels} disabled={!p.markers.length}>
                {t.exportLabels}
              </Button>
            </div>
            {!p.markers.length && <p className="px-1 text-xs text-text-tertiary">{t.noMarkersHint}</p>}
            <ul className="space-y-1">
              {p.markers.map((m) => (
                <li key={m.id} className="flex items-center gap-1.5">
                  <button type="button" className="shrink-0 rounded-md px-1.5 py-1 font-mono text-xs text-brand-primary tabular-nums hover:bg-surface-section focus-visible:shadow-focus focus-visible:outline-none" dir="ltr" onClick={() => props.onSeek(m.at)} title={t.jumpTo}>
                    {fmtTime(m.at / props.rate, 2)}
                  </button>
                  <input
                    className="field h-7 min-w-0 flex-1 text-xs"
                    aria-label={t.markerLabel}
                    defaultValue={m.label}
                    key={m.id + m.label}
                    dir="auto"
                    onKeyDown={(e) => {
                      e.stopPropagation();
                      if (e.key === "Enter") (e.target as HTMLInputElement).blur();
                    }}
                    onBlur={(e) => e.target.value !== m.label && props.onMarker(m.id, { label: e.target.value })}
                  />
                  <IconButton label={t.deleteMarker} size="sm" variant="danger" onClick={() => props.onMarkerDelete(m.id)}>
                    <Trash2 />
                  </IconButton>
                </li>
              ))}
            </ul>
          </div>
        )}
        {tab === "history" && (
          <ol className="space-y-0.5">
            {all.map((e, i) => {
              const cur = i === hs.past.length;
              const fut = i > hs.past.length;
              return (
                <li key={i}>
                  <button
                    type="button"
                    onClick={() => props.history.jump(i)}
                    aria-current={cur ? "step" : undefined}
                    className={cn("w-full truncate rounded-lg px-2 py-1 text-start text-sm focus-visible:shadow-focus focus-visible:outline-none", cur ? "bg-brand-primary-light font-medium text-text-primary" : fut ? "text-text-tertiary hover:bg-surface-section" : "text-text-secondary hover:bg-surface-section")}
                  >
                    {e.label || t.hStart}
                  </button>
                </li>
              );
            })}
          </ol>
        )}
      </div>
    </>
  );
}
