"use client";
// Shared 3D kit: the React viewer. Loads three.js on first render (dynamic import), so a tool's own chunk stays small.
// Strings come from the tool's `t` with the shared `v*` keys (see memory/features/tools-kit-3d.md).
import { forwardRef, useEffect, useImperativeHandle, useRef, useState, type ReactNode } from "react";
import { Camera, Maximize, Target } from "@/components/icons";
import { IconButton } from "@/components/ui/IconButton";
import { Select } from "@/components/ui/Select";
import { Spinner } from "@/components/ui/Spinner";
import { cn } from "@/lib/utils";
import type { ModelData, Vec3 } from "./types";
import type { ViewerEngine, ViewOptions, ViewPreset } from "./engine";

export type ViewerHandle = {
  fit: (v?: ViewPreset) => void;
  screenshot: () => Promise<Blob | null>;
  engine: () => ViewerEngine | null;
};

export type ViewerModel = { data: ModelData; display?: unknown } | null;

type Props = {
  model: ViewerModel;
  options: ViewOptions;
  t: Record<string, string>;
  className?: string;
  /** Keep the camera when the model changes (live previews). */
  keepCamera?: boolean;
  /** Camera view for the first model and whenever this changes. */
  view?: ViewPreset;
  onMeasure?: (d: number | null) => void;
  onCamera?: (pos: Vec3, target: Vec3) => void;
  onReady?: (e: ViewerEngine) => void;
  /** Toolbar: fit, views, measure, screenshot. Default true. */
  toolbar?: boolean;
  onToggleMeasure?: () => void;
  onScreenshot?: () => void;
  /** Overlay content at the bottom start corner (file name, stats). */
  caption?: ReactNode;
  label?: string;
};

export const Viewer3D = forwardRef<ViewerHandle, Props>(function Viewer3D(
  { model, options, t, className, keepCamera, view: initialView = "iso", onMeasure, onCamera, onReady, toolbar = true, onToggleMeasure, onScreenshot, caption, label },
  ref,
) {
  const host = useRef<HTMLDivElement>(null);
  const eng = useRef<ViewerEngine | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "nogl" | "error">("loading");
  const first = useRef(true);
  const cb = useRef({ onMeasure, onCamera });
  cb.current = { onMeasure, onCamera };
  const [view, setView] = useState<ViewPreset>(initialView);

  useEffect(() => {
    let alive = true;
    let e: ViewerEngine | null = null;
    (async () => {
      try {
        const mod = await import("./engine");
        if (!alive || !host.current) return;
        if (!mod.hasWebGL()) {
          setState("nogl");
          return;
        }
        e = new mod.ViewerEngine(host.current, options);
        e.onMeasure = (d) => cb.current.onMeasure?.(d);
        e.onCamera = (p, tg) => cb.current.onCamera?.(p, tg);
        eng.current = e;
        setState("ready");
        onReady?.(e);
      } catch {
        if (alive) setState("error");
      }
    })();
    return () => {
      alive = false;
      e?.dispose();
      eng.current = null;
    };
    // Engine lives for the component's life; options and model flow in through the effects below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (state !== "ready" || !eng.current) return;
    eng.current.setModel(model, { keepCamera: keepCamera && !first.current, view });
    if (model) first.current = false;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [model, state]);

  // A new requested view (e.g. the tool switched shape) refits once the next model is in.
  useEffect(() => {
    setView(initialView);
    first.current = true;
  }, [initialView]);

  useEffect(() => {
    if (state === "ready") eng.current?.setOptions(options);
  }, [options, state]);

  useImperativeHandle(ref, () => ({
    fit: (v) => eng.current?.fit(v),
    screenshot: async () => (eng.current ? eng.current.screenshot() : null),
    engine: () => eng.current,
  }));

  const views: { value: ViewPreset; label: string }[] = [
    { value: "iso", label: t.vViewIso },
    { value: "front", label: t.vViewFront },
    { value: "back", label: t.vViewBack },
    { value: "left", label: t.vViewLeft },
    { value: "right", label: t.vViewRight },
    { value: "top", label: t.vViewTop },
    { value: "bottom", label: t.vViewBottom },
  ];

  return (
    <div
      className={cn("relative min-h-72 overflow-hidden rounded-2xl border border-border bg-surface-section", className)}
      role="group"
      aria-label={label ?? t.vViewerLabel}
    >
      <div ref={host} className="absolute inset-0" />
      {state === "loading" && (
        <div className="absolute inset-0 grid place-items-center">
          <Spinner />
        </div>
      )}
      {(state === "nogl" || state === "error") && (
        <div className="absolute inset-0 grid place-items-center p-6 text-center text-sm text-text-secondary">{state === "nogl" ? t.vNoWebgl : t.vEngineError}</div>
      )}
      {toolbar && state === "ready" && (
        <div className="absolute end-2 top-2 flex flex-wrap items-center justify-end gap-1">
          <Select
            size="sm"
            options={views}
            value={view}
            onChange={(v) => {
              setView(v as ViewPreset);
              eng.current?.fit(v as ViewPreset);
            }}
            aria-label={t.vView}
            containerClassName="w-28"
          />
          <IconButton label={t.vFit} variant="secondary" size="toolbar" onClick={() => eng.current?.fit(view)}>
            <Maximize />
          </IconButton>
          {onToggleMeasure && (
            <IconButton label={t.vMeasure} variant="secondary" size="toolbar" active={options.measure} aria-pressed={options.measure} onClick={onToggleMeasure}>
              <Target />
            </IconButton>
          )}
          {onScreenshot && (
            <IconButton label={t.vScreenshot} variant="secondary" size="toolbar" onClick={onScreenshot}>
              <Camera />
            </IconButton>
          )}
        </div>
      )}
      {caption != null && <div className="pointer-events-none absolute bottom-2 start-2 max-w-[calc(100%-1rem)]">{caption}</div>}
    </div>
  );
});
