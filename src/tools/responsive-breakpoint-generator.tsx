"use client";
import { useMemo, useState } from "react";
import { Plus, Trash2 } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Select } from "@/components/ui/Select";
import { Check, Controls, Field, Panel, Segmented, fmt, type ToolProps } from "./kit";
import { CodeOut, Sl } from "./_design-2/ui";

type Bp = { name: string; px: number };
type Approach = "min" | "max" | "range";
type Fmt = "css" | "scss" | "container" | "custom" | "tailwind" | "js";

const FRAMEWORKS: Record<string, Bp[]> = {
  tailwind: [{ name: "sm", px: 640 }, { name: "md", px: 768 }, { name: "lg", px: 1024 }, { name: "xl", px: 1280 }, { name: "2xl", px: 1536 }],
  bootstrap: [{ name: "sm", px: 576 }, { name: "md", px: 768 }, { name: "lg", px: 992 }, { name: "xl", px: 1200 }, { name: "xxl", px: 1400 }],
  material: [{ name: "sm", px: 600 }, { name: "md", px: 905 }, { name: "lg", px: 1240 }, { name: "xl", px: 1440 }],
  foundation: [{ name: "medium", px: 640 }, { name: "large", px: 1024 }, { name: "xlarge", px: 1200 }, { name: "xxlarge", px: 1440 }],
  bulma: [{ name: "tablet", px: 769 }, { name: "desktop", px: 1024 }, { name: "widescreen", px: 1216 }, { name: "fullhd", px: 1408 }],
  devices: [{ name: "phone", px: 390 }, { name: "tablet", px: 768 }, { name: "laptop", px: 1280 }, { name: "desktop", px: 1920 }],
};

const slug = (s: string) => s.trim().replace(/[^a-zA-Z0-9_-]+/g, "-") || "bp";

export default function ResponsiveBreakpointGenerator({ t, c }: ToolProps) {
  const [fw, setFw] = useState("tailwind");
  const [bps, setBps] = useState<Bp[]>(FRAMEWORKS.tailwind);
  const [approach, setApproach] = useState<Approach>("min");
  const [unit, setUnit] = useState<"px" | "em" | "rem">("px");
  const [format, setFormat] = useState<Fmt>("css");
  const [modern, setModern] = useState(false);
  const [test, setTest] = useState(900);
  const [cname, setCname] = useState("");

  const sorted = useMemo(() => [...bps].filter((b) => b.px > 0).sort((a, b) => a.px - b.px), [bps]);
  const u = (px: number) => (unit === "px" ? `${px}px` : `${+(px / 16).toFixed(4)}${unit}`);
  // Max-width queries stop 0.02px short of the next breakpoint so ranges never overlap (Bootstrap's convention).
  const below = (px: number) => (unit === "px" ? `${px - 0.02}px` : `${+((px - 0.02) / 16).toFixed(4)}${unit}`);

  const conds = useMemo(
    () =>
      sorted.map((b, i) => {
        const next = sorted[i + 1];
        let q: string;
        if (approach === "min") q = modern ? `(width >= ${u(b.px)})` : `(min-width: ${u(b.px)})`;
        else if (approach === "max") q = modern ? `(width < ${u(b.px)})` : `(max-width: ${below(b.px)})`;
        else q = next ? (modern ? `(${u(b.px)} <= width < ${u(next.px)})` : `(min-width: ${u(b.px)}) and (max-width: ${below(next.px)})`) : modern ? `(width >= ${u(b.px)})` : `(min-width: ${u(b.px)})`;
        return { ...b, name: slug(b.name), q };
      }),
    [sorted, approach, unit, modern], // eslint-disable-line react-hooks/exhaustive-deps
  );

  const code = useMemo(() => {
    const cq = cname.trim() ? `${slug(cname)} ` : "";
    switch (format) {
      case "css":
        return conds.map((b) => `/* ${b.name} */\n@media ${b.q} {\n  \n}`).join("\n\n");
      case "container":
        return `.${slug(cname) || "card-container"} {\n  container-type: inline-size;${cname.trim() ? `\n  container-name: ${slug(cname)};` : ""}\n}\n\n` + conds.map((b) => `/* ${b.name} */\n@container ${cq}${b.q} {\n  \n}`).join("\n\n");
      case "custom":
        return conds.map((b) => `@custom-media --${b.name} ${b.q};`).join("\n") + `\n\n/* ${t.customUsage} */\n@media (--${conds[0]?.name ?? "md"}) {\n  \n}`;
      case "scss":
        return `$breakpoints: (\n${conds.map((b) => `  "${b.name}": ${u(b.px)},`).join("\n")}\n);\n\n@mixin ${approach === "max" ? "down" : "up"}($name) {\n  @media (${approach === "max" ? "max" : "min"}-width: map-get($breakpoints, $name)) {\n    @content;\n  }\n}\n\n${conds.map((b) => `@mixin ${b.name} {\n  @media ${b.q} { @content; }\n}`).join("\n\n")}\n\n// ${t.scssUsage}\n.box {\n  @include ${approach === "max" ? "down" : "up"}("${conds[0]?.name ?? "md"}") { padding: 2rem; }\n}`;
      case "tailwind":
        return approach === "max"
          ? `// tailwind.config.js\nmodule.exports = {\n  theme: {\n    screens: {\n${[...conds].reverse().map((b) => `      "${b.name}": { max: "${below(b.px)}" },`).join("\n")}\n    },\n  },\n};`
          : approach === "range"
            ? `// tailwind.config.js\nmodule.exports = {\n  theme: {\n    screens: {\n${sorted.map((b, i) => `      "${slug(b.name)}": ${sorted[i + 1] ? `{ min: "${u(b.px)}", max: "${below(sorted[i + 1].px)}" }` : `"${u(b.px)}"`},`).join("\n")}\n    },\n  },\n};`
            : `/* Tailwind v4: in your CSS */\n@theme {\n${conds.map((b) => `  --breakpoint-${b.name}: ${u(b.px)};`).join("\n")}\n}\n\n// Tailwind v3: tailwind.config.js\nmodule.exports = {\n  theme: {\n    screens: {\n${conds.map((b) => `      "${b.name}": "${u(b.px)}",`).join("\n")}\n    },\n  },\n};`;
      case "js":
        return `export const breakpoints = {\n${conds.map((b) => `  ${/^[a-zA-Z_$][\w$]*$/.test(b.name) ? b.name : `"${b.name}"`}: ${b.px},`).join("\n")}\n};\n\nexport const media = {\n${conds.map((b) => `  ${/^[a-zA-Z_$][\w$]*$/.test(b.name) ? b.name : `"${b.name}"`}: "${b.q}",`).join("\n")}\n};\n\n// ${t.jsUsage}\nconst mq = window.matchMedia(media.${conds[0] && /^[a-zA-Z_$][\w$]*$/.test(conds[0].name) ? conds[0].name : "md"});\nmq.addEventListener("change", (e) => console.log(e.matches));`;
    }
  }, [format, conds, approach, cname, sorted, t]); // eslint-disable-line react-hooks/exhaustive-deps

  // Which breakpoints a viewport of `test` px matches.
  const matches = (i: number) => {
    const b = sorted[i];
    const next = sorted[i + 1];
    if (approach === "min") return test >= b.px;
    if (approach === "max") return test < b.px;
    return test >= b.px && (!next || test < next.px);
  };
  const maxPx = Math.max(1920, (sorted.at(-1)?.px ?? 0) + 200);
  const upd = (i: number, p: Partial<Bp>) => (setBps(bps.map((b, j) => (j === i ? { ...b, ...p } : b))), setFw("custom"));

  return (
    <div className="space-y-4">
      <Controls>
        <div className="w-full sm:w-52">
          <Select
            label={t.framework}
            value={fw}
            onChange={(v) => {
              setFw(v);
              if (FRAMEWORKS[v]) setBps(FRAMEWORKS[v]);
            }}
            options={[...Object.keys(FRAMEWORKS).map((k) => ({ value: k, label: t[k] ?? k })), { value: "custom", label: t.custom }]}
          />
        </div>
        <Segmented
          label={t.approach}
          showLabel
          value={approach}
          onChange={setApproach}
          options={[
            { value: "min", label: t.mobileFirst },
            { value: "max", label: t.desktopFirst },
            { value: "range", label: t.ranges },
          ]}
        />
        <Segmented label={t.unit} showLabel value={unit} onChange={setUnit} options={(["px", "em", "rem"] as const).map((v) => ({ value: v, label: v }))} />
        <Check label={t.rangeSyntax} v={modern} set={setModern} />
      </Controls>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,360px)_1fr]">
        <Panel className="space-y-3">
          <h3 className="text-sm font-semibold text-text-primary">{t.breakpoints}</h3>
          {bps.map((b, i) => (
            <div key={i} className="flex items-center gap-2">
              <input aria-label={t.name} className="field min-w-0 flex-1 font-mono" dir="ltr" value={b.name} onChange={(e) => upd(i, { name: e.target.value })} spellCheck={false} />
              <input aria-label={t.width} className="field w-24 shrink-0 font-mono" dir="ltr" inputMode="numeric" value={b.px || ""} onChange={(e) => upd(i, { px: Math.max(0, parseInt(e.target.value) || 0) })} />
              <span className="text-xs text-text-tertiary">px</span>
              <IconButton label={c.remove} variant="danger" onClick={() => (setBps(bps.filter((_, j) => j !== i)), setFw("custom"))}>
                <Trash2 size={16} aria-hidden="true" />
              </IconButton>
            </div>
          ))}
          <Button size="sm" variant="secondary" className="gap-1.5" onClick={() => (setBps([...bps, { name: `bp${bps.length + 1}`, px: (sorted.at(-1)?.px ?? 0) + 256 }]), setFw("custom"))}>
            <Plus size={15} aria-hidden="true" />
            {t.add}
          </Button>
        </Panel>
        <Panel className="min-w-0 space-y-4">
          <Sl label={t.testWidth} v={test} set={setTest} min={240} max={maxPx} unit="px" />
          <div className="relative h-10 overflow-hidden rounded-xl border border-border bg-surface-section" dir="ltr">
            {sorted.map((b, i) => (
              <div key={b.name + i} className="absolute inset-y-0 border-s border-border-hover" style={{ insetInlineStart: `${(b.px / maxPx) * 100}%` }}>
                <span className="ms-1 text-[11px] text-text-tertiary">{b.name}</span>
              </div>
            ))}
            <div className="absolute inset-y-0 start-0 bg-brand-primary/15 border-e-2 border-brand-primary" style={{ width: `${(test / maxPx) * 100}%` }} />
          </div>
          <div className="flex flex-wrap gap-2" aria-live="polite">
            {sorted.map((b, i) => (
              <span key={b.name + i} className={matches(i) ? "rounded-lg bg-brand-primary-light px-2 py-1 text-xs font-medium text-brand-primary" : "rounded-lg border border-border px-2 py-1 text-xs text-text-tertiary"}>
                {slug(b.name)} {matches(i) ? t.active : ""}
              </span>
            ))}
          </div>
          <p className="text-xs text-text-tertiary">{fmt(t.testHint, { w: test })}</p>
        </Panel>
      </div>
      <Panel className="space-y-3">
        <div className="flex flex-wrap items-end gap-4">
          <Segmented
            label={t.format}
            value={format}
            onChange={setFormat}
            options={[
              { value: "css", label: t.mediaQueries },
              { value: "container", label: t.containerQueries },
              { value: "scss", label: "SCSS" },
              { value: "tailwind", label: "Tailwind" },
              { value: "custom", label: "@custom-media" },
              { value: "js", label: "JS" },
            ]}
          />
          {format === "container" && (
            <Field label={t.containerName} htmlFor="rbg-cn" className="w-full sm:w-48">
              <input id="rbg-cn" className="field font-mono" dir="ltr" value={cname} onChange={(e) => setCname(e.target.value)} placeholder="card" spellCheck={false} />
            </Field>
          )}
        </div>
        <CodeOut code={code ?? ""} c={c} maxH="max-h-[520px]" filename={format === "scss" ? "_breakpoints.scss" : format === "js" ? "breakpoints.js" : format === "tailwind" ? "tailwind.config.js" : "breakpoints.css"} />
      </Panel>
    </div>
  );
}
