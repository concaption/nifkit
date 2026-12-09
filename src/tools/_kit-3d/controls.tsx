"use client";
// Shared 3D kit: view settings (URL-hash friendly flat state), the settings panel for them, and unit formatting.
import { Slider } from "@/components/ui/Slider";
import { Select } from "@/components/ui/Select";
import { Check, Field, Segmented } from "../kit";
import { num } from "./math";
import type { Unit } from "./types";
import type { LightPreset, Shading, ViewOptions } from "./engine";

/** Flat view state, safe for the URL hash. */
export const VIEW_DEFAULTS = {
  shade: "color" as string,
  light: "studio" as string,
  grid: true,
  axes: false,
  bbox: false,
  wire: false,
  normals: false,
  back: false,
  sec: "off" as string,
  secPos: 50,
  secFlip: false,
};
export type ViewState = typeof VIEW_DEFAULTS;
export const VIEW_ALLOWED = {
  shade: ["color", "clay", "normals", "xray"],
  light: ["studio", "soft", "dramatic"],
  sec: ["off", "x", "y", "z"],
} as const;

export const UNITS: Unit[] = ["mm", "cm", "m", "in"];

export function lengthFormatter(unit: Unit) {
  return (v: number) => `${num(v, unit === "mm" ? 2 : 3)} ${unit}`;
}

/** Volume in unit^3 as cm^3 (or in^3 for inches). */
export function volumeText(v: number, unit: Unit) {
  if (unit === "in") return `${num(v, 3)} in³`;
  const mm3 = v * { mm: 1, cm: 1000, m: 1e9, in: 16387.064 }[unit];
  return `${num(mm3 / 1000, 2)} cm³`;
}

export function areaText(a: number, unit: Unit) {
  if (unit === "in") return `${num(a, 2)} in²`;
  const mm2 = a * { mm: 1, cm: 100, m: 1e6, in: 645.16 }[unit];
  return `${num(mm2 / 100, 2)} cm²`;
}

export function toViewOptions(v: ViewState, extra: Partial<ViewOptions> & { formatLength: (n: number) => string }): ViewOptions {
  return {
    shading: v.shade as Shading,
    modelColor: "#8fa3bf",
    wireframe: v.wire,
    normals: v.normals,
    grid: v.grid,
    axes: v.axes,
    bbox: v.bbox,
    light: v.light as LightPreset,
    backfaces: v.back,
    section: v.sec as ViewOptions["section"],
    sectionPos: v.secPos / 100,
    sectionFlip: v.secFlip,
    measure: false,
    bed: null,
    ...extra,
  };
}

/** Viewer settings: shading, light, overlays and the section plane. */
export function ViewControls({ v, patch, t, minimal = false }: { v: ViewState; patch: (p: Partial<ViewState>) => void; t: Record<string, string>; minimal?: boolean }) {
  return (
    <div className="space-y-4">
      <Field label={t.vShading}>
        <Segmented
          value={v.shade}
          onChange={(shade) => patch({ shade })}
          label={t.vShading}
          size="sm"
          options={[
            { value: "color", label: t.vShadeColor },
            { value: "clay", label: t.vShadeClay },
            { value: "normals", label: t.vShadeNormals },
            { value: "xray", label: t.vShadeXray },
          ]}
        />
      </Field>
      <Select
        label={t.vLight}
        size="sm"
        value={v.light}
        onChange={(light) => patch({ light })}
        options={[
          { value: "studio", label: t.vLightStudio },
          { value: "soft", label: t.vLightSoft },
          { value: "dramatic", label: t.vLightDramatic },
        ]}
      />
      <div className="grid grid-cols-2 gap-x-3 gap-y-2">
        <Check label={t.vGrid} v={v.grid} set={(grid) => patch({ grid })} />
        <Check label={t.vBox} v={v.bbox} set={(bbox) => patch({ bbox })} />
        <Check label={t.vWire} v={v.wire} set={(wire) => patch({ wire })} />
        {!minimal && <Check label={t.vAxes} v={v.axes} set={(axes) => patch({ axes })} />}
        {!minimal && <Check label={t.vNormals} v={v.normals} set={(normals) => patch({ normals })} />}
        {!minimal && <Check label={t.vBackfaces} v={v.back} set={(back) => patch({ back })} />}
      </div>
      <Field label={t.vSection} hint={v.sec !== "off" ? t.vSectionHint : undefined}>
        <Segmented
          value={v.sec}
          onChange={(sec) => patch({ sec })}
          label={t.vSection}
          size="sm"
          options={[
            { value: "off", label: t.vOff },
            { value: "x", label: "X" },
            { value: "y", label: "Y" },
            { value: "z", label: "Z" },
          ]}
        />
      </Field>
      {v.sec !== "off" && (
        <div className="space-y-2">
          <Slider label={t.vSectionPos} value={v.secPos} min={0} max={100} step={1} showValue formatValue={(n) => `${n}%`} onChange={(secPos) => patch({ secPos })} />
          <Check label={t.vSectionFlip} v={v.secFlip} set={(secFlip) => patch({ secFlip })} />
        </div>
      )}
    </div>
  );
}
