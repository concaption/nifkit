"use client";
// Right-hand properties panel: settings of the selected clip, the selected transition, or the project.
import type { ReactNode } from "react";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Slider } from "@/components/ui/Slider";
import { Textarea } from "@/components/ui/Textarea";
import { Check, Segmented, fmt } from "../kit";
import { TimeInput } from "../_media/ui";
import { Copy, FlipH, FlipV, RotateCcw, RotateCw, Trash2 } from "./icons-map";
import { DEFAULT_TEXT, SPEEDS, clipLen, hasTime, layoutMain, mainTrack, mediaOf, placeAll, projectDuration, updateClip, type Aspect, type Clip, type Project, type TextStyle } from "./model";
import { FONTS } from "./render";
import { Section } from "./shell";
import { fmtTc, type History } from "./state";

type T = Record<string, string>;

const pct = (x: number) => `${Math.round(x * 100)}%`;

function Row({ children }: { children: ReactNode }) {
  return <div className="grid grid-cols-2 gap-3">{children}</div>;
}

export function Inspector({
  t,
  hist,
  selected,
  selTrans,
  onDelete,
  onDuplicate,
}: {
  t: T;
  hist: History;
  selected: string[];
  selTrans: string | null;
  onDelete: () => void;
  onDuplicate: () => void;
}) {
  const p = hist.project;
  if (selTrans) {
    const c = p.clips.find((x) => x.id === selTrans);
    if (c) return <TransitionPanel t={t} hist={hist} c={c} />;
  }
  if (selected.length > 1) return <p className="p-4 text-sm text-text-secondary">{fmt(t.nSelected, { n: selected.length })}</p>;
  const c = selected.length === 1 ? p.clips.find((x) => x.id === selected[0]) : undefined;
  if (!c) return <ProjectPanel t={t} hist={hist} />;
  return <ClipPanel key={c.id} t={t} hist={hist} c={c} onDelete={onDelete} onDuplicate={onDuplicate} />;
}

function ProjectPanel({ t, hist }: { t: T; hist: History }) {
  const p = hist.project;
  const set = (patch: Partial<Project>, key?: string) => hist.commit({ ...p, ...patch }, key);
  return (
    <div>
      <Section title={t.project}>
        <Input label={t.projectName} value={p.name} dir="auto" onChange={(e) => set({ name: e.target.value }, "name")} />
        <Select
          label={t.aspect}
          value={p.aspect}
          onChange={(v) => set({ aspect: v as Aspect })}
          options={[
            { value: "16:9", label: `16:9 ${t.aspectWide}` },
            { value: "9:16", label: `9:16 ${t.aspectVertical}` },
            { value: "1:1", label: `1:1 ${t.aspectSquare}` },
            { value: "4:5", label: `4:5 ${t.aspectPortrait}` },
            { value: "original", label: t.aspectOriginal },
          ]}
        />
        <label className="label">
          {t.background}
          <input type="color" className="color-input mt-1.5 block" value={p.background} onChange={(e) => set({ background: e.target.value }, "bg")} />
        </label>
      </Section>
      <Section title={t.overview}>
        <dl className="grid grid-cols-2 gap-2 text-sm">
          <dt className="text-text-tertiary">{t.duration}</dt>
          <dd className="font-mono tabular-nums text-text-primary" dir="ltr">
            {fmtTc(projectDuration(p))}
          </dd>
          <dt className="text-text-tertiary">{t.clips}</dt>
          <dd className="tabular-nums text-text-primary">{p.clips.length}</dd>
          <dt className="text-text-tertiary">{t.mediaFiles}</dt>
          <dd className="tabular-nums text-text-primary">{p.media.length}</dd>
        </dl>
        <p className="text-xs text-text-tertiary">{t.selectHint}</p>
      </Section>
    </div>
  );
}

function TransitionPanel({ t, hist, c }: { t: T; hist: History; c: Clip }) {
  const p = hist.project;
  const lay = layoutMain(p);
  const i = lay.findIndex((x) => x.clip.id === c.id);
  const prev = lay[i - 1];
  const max = prev ? Math.max(0.1, Math.min(3, Math.min(clipLen(prev.clip), clipLen(c)) / 2 - 0.02)) : 1;
  const type = c.transition?.type ?? "none";
  return (
    <Section title={t.transition}>
      <Segmented
        label={t.transition}
        value={type}
        onChange={(v) => hist.commit(updateClip(p, c.id, { transition: v === "none" ? undefined : { type: v, dur: c.transition?.dur ?? Math.min(0.75, max) } }))}
        options={[
          { value: "none", label: t.none },
          { value: "fade", label: t.crossfade },
          { value: "fadeblack", label: t.fadeBlack },
        ]}
      />
      {c.transition && (
        <Slider
          label={t.transitionLength}
          value={Math.min(c.transition.dur, max)}
          min={0.1}
          max={max}
          step={0.05}
          showValue
          formatValue={(x) => `${x.toFixed(2)} s`}
          thumbLabel={t.transitionLength}
          onChange={(v) => hist.commit(updateClip(p, c.id, { transition: { ...c.transition!, dur: v } }), `tr:${c.id}`)}
        />
      )}
      <p className="text-xs text-text-tertiary">{t.transitionHint}</p>
    </Section>
  );
}

function ClipPanel({ t, hist, c, onDelete, onDuplicate }: { t: T; hist: History; c: Clip; onDelete: () => void; onDuplicate: () => void }) {
  const p = hist.project;
  const m = mediaOf(p, c.mediaId);
  const isMain = c.trackId === mainTrack(p).id;
  const pl = placeAll(p).find((x) => x.clip.id === c.id)!;
  const len = pl.len;
  const set = (patch: Partial<Clip>, key?: string) => hist.commit(updateClip(hist.get(), c.id, patch), key ? `${c.id}:${key}` : undefined);
  const visual = c.kind === "video" || c.kind === "image";
  const sound = c.kind === "video" || c.kind === "audio";
  const st: TextStyle = c.textStyle ?? DEFAULT_TEXT;
  const setText = (patch: Partial<TextStyle>, key?: string) => set({ textStyle: { ...st, ...patch } }, key ? `text:${key}` : undefined);
  const maxFade = Math.max(0, Math.min(5, len / 2));
  const kindLabel = { video: t.kindVideo, image: t.kindImage, audio: t.kindAudio, text: t.kindText }[c.kind];

  return (
    <div>
      <Section
        title={kindLabel}
        action={
          <div className="flex items-center">
            <IconButton size="sm" label={t.duplicate} onClick={onDuplicate}>
              <Copy size={14} aria-hidden="true" />
            </IconButton>
            <IconButton size="sm" variant="danger" label={t.delete} onClick={onDelete}>
              <Trash2 size={14} aria-hidden="true" />
            </IconButton>
          </div>
        }
      >
        <p className="truncate text-sm font-medium text-text-primary" dir="auto" title={m?.name}>
          {c.kind === "text" ? st.text.split("\n")[0] || t.text : (m?.name ?? t.missingFile)}
        </p>
        <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
          <dt className="text-text-tertiary">{t.start}</dt>
          <dd className="font-mono tabular-nums" dir="ltr">
            {fmtTc(pl.start)}
          </dd>
          <dt className="text-text-tertiary">{t.length}</dt>
          <dd className="font-mono tabular-nums" dir="ltr">
            {fmtTc(len)}
          </dd>
          {hasTime(c) && (
            <>
              <dt className="text-text-tertiary">{t.sourceRange}</dt>
              <dd className="font-mono tabular-nums" dir="ltr">
                {fmtTc(c.in)} - {fmtTc(c.out)}
              </dd>
            </>
          )}
        </dl>
        {!isMain && (
          <div className="flex flex-wrap gap-3">
            <TimeInput label={t.start} value={c.start} onChange={(v) => set({ start: v })} />
            {!hasTime(c) && <TimeInput label={t.length} value={len} onChange={(v) => set({ in: 0, out: Math.max(0.1, v) })} />}
          </div>
        )}
        {isMain && !hasTime(c) && <TimeInput label={t.length} value={len} onChange={(v) => set({ in: 0, out: Math.max(0.1, v) })} />}
        {hasTime(c) && (
          <Select
            label={t.speed}
            value={String(c.speed)}
            onChange={(v) => set({ speed: Number(v) })}
            options={SPEEDS.map((s) => ({ value: String(s), label: `${s}x` }))}
          />
        )}
      </Section>

      {c.kind === "text" && (
        <Section title={t.text}>
          <Textarea label={t.textContent} rows={3} dir="auto" value={st.text} onChange={(e) => setText({ text: e.target.value }, "text")} />
          <Select label={t.font} value={st.font} onChange={(v) => setText({ font: v })} options={FONTS} />
          <Slider label={t.fontSize} value={st.size} min={0.02} max={0.3} step={0.005} showValue formatValue={pct} thumbLabel={t.fontSize} onChange={(v) => setText({ size: v }, "size")} />
          <div className="flex flex-wrap items-end gap-3">
            <label className="label">
              {t.color}
              <input type="color" className="color-input mt-1.5 block" value={st.color} onChange={(e) => setText({ color: e.target.value }, "color")} />
            </label>
            <Check label={t.bold} v={st.bold} set={(v) => setText({ bold: v })} />
            <Check label={t.italic} v={st.italic} set={(v) => setText({ italic: v })} />
          </div>
          <Segmented
            label={t.align}
            showLabel
            value={st.align}
            onChange={(v) => setText({ align: v })}
            options={[
              { value: "left", label: t.alignLeft },
              { value: "center", label: t.alignCenter },
              { value: "right", label: t.alignRight },
            ]}
          />
          <Check label={t.outline} v={st.outline} set={(v) => setText({ outline: v })} />
          <Check label={t.backgroundBox} v={st.box} set={(v) => setText({ box: v })} />
          {st.box && (
            <div className="flex flex-wrap items-end gap-3">
              <label className="label">
                {t.boxColor}
                <input type="color" className="color-input mt-1.5 block" value={st.boxColor} onChange={(e) => setText({ boxColor: e.target.value }, "boxc")} />
              </label>
              <div className="min-w-32 flex-1">
                <Slider label={t.boxOpacity} value={st.boxOpacity} min={0} max={1} step={0.05} showValue formatValue={pct} thumbLabel={t.boxOpacity} onChange={(v) => setText({ boxOpacity: v }, "boxo")} />
              </div>
            </div>
          )}
        </Section>
      )}

      {sound && (
        <Section title={t.audio}>
          <Slider label={t.volume} value={c.volume} min={0} max={2} step={0.05} showValue formatValue={pct} thumbLabel={t.volume} onChange={(v) => set({ volume: v }, "vol")} />
          <Check label={t.mute} v={c.muted} set={(v) => set({ muted: v })} />
        </Section>
      )}

      <Section title={t.fades}>
        <Row>
          <Slider label={t.fadeIn} value={Math.min(c.fadeIn, maxFade)} min={0} max={maxFade || 0.1} step={0.05} showValue formatValue={(x) => `${x.toFixed(1)} s`} thumbLabel={t.fadeIn} onChange={(v) => set({ fadeIn: v }, "fi")} />
          <Slider label={t.fadeOut} value={Math.min(c.fadeOut, maxFade)} min={0} max={maxFade || 0.1} step={0.05} showValue formatValue={(x) => `${x.toFixed(1)} s`} thumbLabel={t.fadeOut} onChange={(v) => set({ fadeOut: v }, "fo")} />
        </Row>
        <p className="text-xs text-text-tertiary">{isMain ? t.fadesMainHint : sound && !visual ? t.fadesAudioHint : t.fadesOverlayHint}</p>
      </Section>

      {(visual || c.kind === "text") && !isMain && (
        <Section
          title={t.position}
          action={
            <Button size="sm" variant="ghost" onClick={() => set({ x: 0.5, y: 0.5 })}>
              {t.center}
            </Button>
          }
        >
          <Row>
            <Slider label={t.posX} value={c.x} min={0} max={1} step={0.005} showValue formatValue={pct} thumbLabel={t.posX} onChange={(v) => set({ x: v }, "x")} />
            <Slider label={t.posY} value={c.y} min={0} max={1} step={0.005} showValue formatValue={pct} thumbLabel={t.posY} onChange={(v) => set({ y: v }, "y")} />
          </Row>
          {visual && <Slider label={t.scale} value={c.scale} min={0.05} max={2} step={0.01} showValue formatValue={pct} thumbLabel={t.scale} onChange={(v) => set({ scale: v }, "scale")} />}
          <Slider label={t.opacity} value={c.opacity} min={0} max={1} step={0.01} showValue formatValue={pct} thumbLabel={t.opacity} onChange={(v) => set({ opacity: v }, "op")} />
          <p className="text-xs text-text-tertiary">{t.dragOnPreview}</p>
        </Section>
      )}

      {visual && isMain && (
        <Section title={t.framing}>
          <Segmented
            label={t.framing}
            value={c.fit}
            onChange={(v) => set({ fit: v })}
            options={[
              { value: "fit", label: t.fit },
              { value: "fill", label: t.fill },
            ]}
          />
          <p className="text-xs text-text-tertiary">{c.fit === "fit" ? t.fitHint : t.fillHint}</p>
        </Section>
      )}

      {visual && (
        <>
          <Section
            title={t.cropRotate}
            action={
              <Button size="sm" variant="ghost" onClick={() => set({ cropL: 0, cropT: 0, cropR: 0, cropB: 0, rotate: 0, flipH: false, flipV: false })}>
                {t.reset}
              </Button>
            }
          >
            <div className="flex flex-wrap gap-1">
              <IconButton variant="secondary" size="sm" label={t.rotateLeft} onClick={() => set({ rotate: (((c.rotate + 270) % 360) as Clip["rotate"]) })}>
                <RotateCcw size={14} aria-hidden="true" />
              </IconButton>
              <IconButton variant="secondary" size="sm" label={t.rotateRight} onClick={() => set({ rotate: (((c.rotate + 90) % 360) as Clip["rotate"]) })}>
                <RotateCw size={14} aria-hidden="true" />
              </IconButton>
              <IconButton variant="secondary" size="sm" label={t.flipH} active={c.flipH} onClick={() => set({ flipH: !c.flipH })}>
                <FlipH size={14} aria-hidden="true" />
              </IconButton>
              <IconButton variant="secondary" size="sm" label={t.flipV} active={c.flipV} onClick={() => set({ flipV: !c.flipV })}>
                <FlipV size={14} aria-hidden="true" />
              </IconButton>
              <span className="ms-1 self-center text-xs tabular-nums text-text-tertiary">{c.rotate}°</span>
            </div>
            <Row>
              <Slider label={t.cropLeft} value={c.cropL} min={0} max={0.45} step={0.005} showValue formatValue={pct} thumbLabel={t.cropLeft} onChange={(v) => set({ cropL: v }, "cl")} />
              <Slider label={t.cropRight} value={c.cropR} min={0} max={0.45} step={0.005} showValue formatValue={pct} thumbLabel={t.cropRight} onChange={(v) => set({ cropR: v }, "cr")} />
              <Slider label={t.cropTop} value={c.cropT} min={0} max={0.45} step={0.005} showValue formatValue={pct} thumbLabel={t.cropTop} onChange={(v) => set({ cropT: v }, "ct")} />
              <Slider label={t.cropBottom} value={c.cropB} min={0} max={0.45} step={0.005} showValue formatValue={pct} thumbLabel={t.cropBottom} onChange={(v) => set({ cropB: v }, "cb")} />
            </Row>
          </Section>
          <Section
            title={t.filters}
            action={
              <Button size="sm" variant="ghost" onClick={() => set({ brightness: 1, contrast: 1, saturation: 1, grayscale: false, blur: 0 })}>
                {t.reset}
              </Button>
            }
          >
            <Slider label={t.brightness} value={c.brightness} min={0} max={2} step={0.01} showValue formatValue={pct} thumbLabel={t.brightness} onChange={(v) => set({ brightness: v }, "br")} />
            <Slider label={t.contrast} value={c.contrast} min={0} max={2} step={0.01} showValue formatValue={pct} thumbLabel={t.contrast} onChange={(v) => set({ contrast: v }, "co")} />
            <Slider label={t.saturation} value={c.saturation} min={0} max={2} step={0.01} showValue formatValue={pct} thumbLabel={t.saturation} onChange={(v) => set({ saturation: v }, "sa")} />
            <Slider label={t.blur} value={c.blur} min={0} max={5} step={0.1} showValue formatValue={(x) => `${x.toFixed(1)}`} thumbLabel={t.blur} onChange={(v) => set({ blur: v }, "bl")} />
            <Check label={t.grayscale} v={c.grayscale} set={(v) => set({ grayscale: v })} />
          </Section>
        </>
      )}
    </div>
  );
}
