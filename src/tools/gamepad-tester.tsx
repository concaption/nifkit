"use client";
// Gamepad tester: every connected controller live (Gamepad API). Standard-layout diagram drawn in SVG (no brand art),
// stick circularity and drift plots with a deadzone suggestion, trigger travel, rumble test, report-rate measurement,
// a full button/axis table and a mapping wizard for controllers without the standard layout. Nothing leaves the page.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Slider } from "@/components/ui/Slider";
import { Activity, Download, RotateCcw, Target, Zap } from "@/components/icons";
import { cn } from "@/lib/utils";
import { ChipGroup, CopyButton, DataTable, Disclosure, EmptyState, ErrorText, KeyValue, MiniStats, download, fmt, type ToolProps } from "./kit";
import { CircularityMeter, DriftMeter, applyDeadzone, parsePadId, pollingStats } from "./_kit-sim/gamepad";
import { css, useSimTheme } from "./_kit-sim/theme";

type Btn = { pressed: boolean; touched: boolean; value: number };
type Snap = { index: number; id: string; mapping: string; buttons: Btn[]; axes: number[]; timestamp: number; effects: string[] | null; hasRumble: boolean };

function readPads(): (Gamepad | null)[] {
  try {
    return Array.from(navigator.getGamepads?.() ?? []);
  } catch {
    return [];
  }
}

function snap(g: Gamepad): Snap {
  const va = (g as Gamepad & { vibrationActuator?: { effects?: string[]; playEffect?: unknown } | null }).vibrationActuator;
  return {
    index: g.index,
    id: g.id,
    mapping: g.mapping,
    buttons: g.buttons.map((b) => ({ pressed: b.pressed, touched: b.touched, value: b.value })),
    axes: Array.from(g.axes),
    timestamp: g.timestamp,
    effects: va?.effects ? Array.from(va.effects) : null,
    hasRumble: !!va && typeof va.playEffect === "function",
  };
}

type Meters = { circ: [CircularityMeter, CircularityMeter]; trail: [number[], number[]]; presses: number[]; prevPressed: boolean[] };
const newMeters = (): Meters => ({ circ: [new CircularityMeter(), new CircularityMeter()], trail: [[], []], presses: [], prevPressed: [] });

/* ------------------------------------------------------------ stick plot */

function StickPlot({ x, y, meter, trail, dz, label, size = 168 }: { x: number; y: number; meter: CircularityMeter; trail: number[]; dz: number; label: string; size?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const th = useSimTheme();
  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (cv.width !== size * dpr) {
      cv.width = size * dpr;
      cv.height = size * dpr;
    }
    const g = cv.getContext("2d")!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const c = size / 2,
      R = size / 2 - 10;
    g.clearRect(0, 0, size, size);
    g.fillStyle = css(th.card);
    g.beginPath();
    g.arc(c, c, R + 6, 0, Math.PI * 2);
    g.fill();
    // grid
    g.strokeStyle = css(th.border);
    g.lineWidth = 1;
    g.beginPath();
    g.arc(c, c, R, 0, Math.PI * 2);
    g.moveTo(c - R, c);
    g.lineTo(c + R, c);
    g.moveTo(c, c - R);
    g.lineTo(c, c + R);
    g.stroke();
    // deadzone
    g.fillStyle = css(th.muted, 0.15);
    g.beginPath();
    g.arc(c, c, R * dz, 0, Math.PI * 2);
    g.fill();
    // reached rim (circularity)
    const n = meter.sectors;
    g.strokeStyle = css(th.brand, 0.85);
    g.lineWidth = 2;
    g.beginPath();
    let open = false;
    for (let i = 0; i <= n; i++) {
      const r = meter.max[i % n];
      const a = ((i % n) + 0.5) * ((Math.PI * 2) / n);
      if (r <= 0) {
        open = false;
        continue;
      }
      const px = c + Math.cos(a) * r * R,
        py = c + Math.sin(a) * r * R;
      if (!open) g.moveTo(px, py);
      else g.lineTo(px, py);
      open = true;
    }
    g.stroke();
    // trail
    g.fillStyle = css(th.text, 0.25);
    for (let i = 0; i < trail.length; i += 2) g.fillRect(c + trail[i] * R - 1, c + trail[i + 1] * R - 1, 2, 2);
    // current
    g.fillStyle = css(th.brand);
    g.beginPath();
    g.arc(c + x * R, c + y * R, 5, 0, Math.PI * 2);
    g.fill();
  });
  return <canvas ref={ref} role="img" aria-label={label} style={{ width: size, height: size }} className="mx-auto block" />;
}

/* ------------------------------------------------------------ diagram */

function PadDiagram({ s, label }: { s: Snap; label: string }) {
  const b = (i: number) => s.buttons[i]?.value ?? 0;
  const on = (i: number) => !!s.buttons[i]?.pressed;
  const ax = (i: number) => s.axes[i] ?? 0;
  const part = (i: number) => cn("transition-[fill-opacity] duration-75 stroke-[1.5]", on(i) ? "fill-brand-primary stroke-brand-primary" : "fill-surface-card stroke-border-strong");
  const pressFill = (i: number) => ({ fillOpacity: on(i) ? Math.max(0.35, b(i)) : 1 });
  const stick = (cx: number, cy: number, axX: number, axY: number, btn: number) => (
    <g>
      <circle cx={cx} cy={cy} r={26} className="fill-surface-section stroke-border-strong stroke-[1.5]" />
      <circle cx={cx + ax(axX) * 12} cy={cy + ax(axY) * 12} r={15} className={part(btn)} style={pressFill(btn)} />
      <text x={cx} y={cy + 44} textAnchor="middle" className="fill-text-tertiary text-[10px]">
        {`${btn}`}
      </text>
    </g>
  );
  const face = (cx: number, cy: number, i: number) => (
    <g>
      <circle cx={cx} cy={cy} r={12} className={part(i)} style={pressFill(i)} />
      <text x={cx} y={cy + 3.5} textAnchor="middle" className={cn("text-[10px] font-semibold", on(i) ? "fill-brand-on-primary" : "fill-text-secondary")}>
        {i}
      </text>
    </g>
  );
  const trig = (x: number, i: number) => (
    <g>
      <rect x={x} y={4} width={56} height={22} rx={8} className="fill-surface-section stroke-border-strong stroke-[1.5]" />
      <rect x={x + 2} y={6} width={Math.max(0, 52 * b(i))} height={18} rx={6} className="fill-brand-primary" />
      <text x={x + 28} y={19} textAnchor="middle" className="fill-text-secondary text-[10px] font-semibold">
        {i}
      </text>
    </g>
  );
  return (
    <svg viewBox="0 0 400 270" role="img" aria-label={label} className="mx-auto block h-auto w-full max-w-[520px]">
      {trig(78, 6)}
      {trig(266, 7)}
      <rect x={70} y={32} width={74} height={14} rx={7} className={part(4)} style={pressFill(4)} />
      <rect x={256} y={32} width={74} height={14} rx={7} className={part(5)} style={pressFill(5)} />
      <path
        d="M122 50 H278 C326 50 356 70 368 108 L390 196 C398 232 376 256 348 250 C326 245 312 224 294 206 H106 C88 224 74 245 52 250 C24 256 2 232 10 196 L32 108 C44 70 74 50 122 50 Z"
        className="fill-surface-card stroke-border-strong stroke-[1.5]"
      />
      {stick(110, 112, 0, 1, 10)}
      {stick(248, 170, 2, 3, 11)}
      {/* D-pad */}
      <g>
        <rect x={142} y={146} width={22} height={22} rx={5} className={part(12)} style={pressFill(12)} />
        <rect x={142} y={190} width={22} height={22} rx={5} className={part(13)} style={pressFill(13)} />
        <rect x={120} y={168} width={22} height={22} rx={5} className={part(14)} style={pressFill(14)} />
        <rect x={164} y={168} width={22} height={22} rx={5} className={part(15)} style={pressFill(15)} />
      </g>
      {face(292, 136, 0)}
      {face(318, 110, 1)}
      {face(266, 110, 2)}
      {face(292, 84, 3)}
      <rect x={168} y={92} width={22} height={11} rx={5.5} className={part(8)} style={pressFill(8)} />
      <rect x={210} y={92} width={22} height={11} rx={5.5} className={part(9)} style={pressFill(9)} />
      <circle cx={200} cy={128} r={11} className={part(16)} style={pressFill(16)} />
      {s.buttons.length > 17 && <rect x={190} y={150} width={20} height={14} rx={4} className={part(17)} style={pressFill(17)} />}
    </svg>
  );
}

/* ------------------------------------------------------------ tool */

const STD_NAMES = 17;
// JSON keys of the mapping export (code identifiers, not UI text).
const STD_KEYS = ["south", "east", "west", "north", "leftBumper", "rightBumper", "leftTrigger", "rightTrigger", "back", "start", "leftStick", "rightStick", "dpadUp", "dpadDown", "dpadLeft", "dpadRight", "guide"];

export default function GamepadTester({ t, c }: ToolProps) {
  const [supported, setSupported] = useState<boolean | null>(null);
  const [pads, setPads] = useState<Snap[]>([]);
  const [sel, setSel] = useState<number | null>(null);
  const [dz, setDz] = useState(0.1);
  const meters = useRef(new Map<number, Meters>());
  const [, bump] = useState(0);
  const drift = useRef<{ until: number; m: [DriftMeter, DriftMeter] } | null>(null);
  const [driftRes, setDriftRes] = useState<{ left: ReturnType<DriftMeter["result"]>; right: ReturnType<DriftMeter["result"]> } | null>(null);
  const [driftLeft, setDriftLeft] = useState(0);
  const [poll, setPoll] = useState<{ state: "idle" | "run" | "done"; left: number; res: ReturnType<typeof pollingStats> | "none" }>({ state: "idle", left: 0, res: null });
  const [rumble, setRumble] = useState({ strong: 0.8, weak: 0.5, ms: 600 });
  const [rumbleErr, setRumbleErr] = useState<string | null>(null);
  const [wiz, setWiz] = useState<{ step: number; base: { buttons: boolean[]; axes: number[] }; map: (string | null)[] } | null>(null);
  const wizRef = useRef(wiz);
  wizRef.current = wiz;
  const selRef = useRef(sel);
  selRef.current = sel;

  useEffect(() => {
    const ok = typeof navigator !== "undefined" && typeof navigator.getGamepads === "function";
    setSupported(ok);
    if (!ok) return;
    let raf = 0;
    let lastSig = "";
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const list = readPads().filter((g): g is Gamepad => !!g && g.connected);
      const snaps = list.map(snap);
      for (const s of snaps) {
        let m = meters.current.get(s.index);
        if (!m) meters.current.set(s.index, (m = newMeters()));
        for (let k = 0; k < 2; k++) {
          const x = s.axes[k * 2] ?? 0,
            y = s.axes[k * 2 + 1] ?? 0;
          m.circ[k].add(x, y);
          const tr = m.trail[k];
          tr.push(x, y);
          if (tr.length > 400) tr.splice(0, tr.length - 400);
        }
        s.buttons.forEach((b, i) => {
          if (b.pressed && !m!.prevPressed[i]) m!.presses[i] = (m!.presses[i] ?? 0) + 1;
          m!.prevPressed[i] = b.pressed;
        });
      }
      const cur = snaps.find((s) => s.index === selRef.current) ?? snaps[0];
      // drift window
      const d = drift.current;
      if (d && cur) {
        d.m[0].add(cur.axes[0] ?? 0, cur.axes[1] ?? 0);
        d.m[1].add(cur.axes[2] ?? 0, cur.axes[3] ?? 0);
        const left = Math.max(0, Math.ceil((d.until - performance.now()) / 1000));
        setDriftLeft(left);
        if (performance.now() >= d.until) {
          setDriftRes({ left: d.m[0].result(), right: d.m[1].result() });
          drift.current = null;
        }
      }
      // mapping wizard: first control that moves from its starting state
      const w = wizRef.current;
      if (w && cur && w.step < STD_NAMES) {
        let hit: string | null = null;
        cur.buttons.forEach((b, i) => {
          if (!hit && b.pressed && !w.base.buttons[i]) hit = `b${i}`;
        });
        if (!hit)
          cur.axes.forEach((v, i) => {
            if (!hit && Math.abs(v - (w.base.axes[i] ?? 0)) > 0.6) hit = `${v > (w.base.axes[i] ?? 0) ? "+" : "-"}a${i}`;
          });
        if (hit) {
          const map = w.map.slice();
          map[w.step] = hit;
          // wait for release before the next step: new baseline is "everything pressed now"
          setWiz({ step: w.step + 1, base: { buttons: cur.buttons.map((b) => b.pressed), axes: cur.axes.map((v) => (Math.abs(v) > 0.6 ? v : 0)) }, map });
        } else {
          // released controls count as idle again
          const nb = w.base.buttons.map((p, i) => p && !!cur.buttons[i]?.pressed);
          const na = w.base.axes.map((v, i) => (Math.abs(cur.axes[i] ?? 0) > 0.6 ? v : 0));
          if (nb.some((p, i) => p !== w.base.buttons[i]) || na.some((v, i) => v !== w.base.axes[i])) setWiz({ ...w, base: { buttons: nb, axes: na } });
        }
      }
      const sig = snaps.map((s) => s.index + ":" + s.timestamp + ":" + s.buttons.length).join("|");
      if (sig !== lastSig) {
        lastSig = sig;
        setPads(snaps);
      }
    };
    raf = requestAnimationFrame(tick);
    const onConn = () => bump((n) => n + 1);
    window.addEventListener("gamepadconnected", onConn);
    window.addEventListener("gamepaddisconnected", onConn);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("gamepadconnected", onConn);
      window.removeEventListener("gamepaddisconnected", onConn);
    };
  }, []);

  useEffect(() => {
    if (pads.length && (sel === null || !pads.some((p) => p.index === sel))) setSel(pads[0].index);
  }, [pads, sel]);

  const s = pads.find((p) => p.index === sel) ?? pads[0] ?? null;
  const m = s ? (meters.current.get(s.index) ?? newMeters()) : null;
  const std = s?.mapping === "standard";
  const info = s ? parsePadId(s.id) : null;
  const btnName = useCallback((i: number) => (std && i < STD_NAMES ? t[`btn${i}`] : fmt(t.btnN, { n: i })), [std, t]);
  const axisName = useCallback((i: number) => (std && i < 4 ? t[`axis${i}`] : fmt(t.axisN, { n: i })), [std, t]);

  const livePad = (): (Gamepad & { vibrationActuator?: { playEffect(type: string, p: object): Promise<string>; reset?: () => Promise<string> } }) | null => {
    if (!s) return null;
    return (readPads()[s.index] as never) ?? null;
  };
  const playRumble = async (type: "dual-rumble" | "trigger-rumble", side?: "l" | "r") => {
    setRumbleErr(null);
    const g = livePad();
    const va = g?.vibrationActuator;
    if (!va) return setRumbleErr(t.rumbleNone);
    try {
      const p: Record<string, number> = { duration: rumble.ms, startDelay: 0, strongMagnitude: rumble.strong, weakMagnitude: rumble.weak };
      if (type === "trigger-rumble") {
        p.leftTrigger = side === "l" ? rumble.strong : 0;
        p.rightTrigger = side === "r" ? rumble.strong : 0;
      }
      const r = await va.playEffect(type, p);
      if (r === "preempted") return;
    } catch {
      setRumbleErr(t.rumbleFailed);
    }
  };
  const stopRumble = () => {
    livePad()
      ?.vibrationActuator?.reset?.()
      .catch(() => {});
  };

  const startDrift = () => {
    setDriftRes(null);
    drift.current = { until: performance.now() + 3000, m: [new DriftMeter(), new DriftMeter()] };
    setDriftLeft(3);
  };

  const measurePoll = () => {
    if (!s) return;
    const idx = s.index;
    const times: number[] = [];
    let last = -1;
    const end = performance.now() + 5000;
    setPoll({ state: "run", left: 5, res: null });
    const ch = new MessageChannel();
    let n = 0;
    ch.port1.onmessage = () => {
      const g = readPads()[idx];
      if (g && g.timestamp !== last) {
        last = g.timestamp;
        times.push(g.timestamp);
      }
      const now = performance.now();
      if (++n % 200 === 0) setPoll((p) => ({ ...p, left: Math.max(0, Math.ceil((end - now) / 1000)) }));
      if (now < end) ch.port2.postMessage(0);
      else {
        ch.port1.close();
        setPoll({ state: "done", left: 0, res: pollingStats(times) ?? "none" });
      }
    };
    ch.port2.postMessage(0);
  };

  const resetMeters = () => {
    if (!s) return;
    meters.current.set(s.index, newMeters());
    bump((n) => n + 1);
  };

  const startWizard = () => {
    if (!s) return;
    setWiz({ step: 0, base: { buttons: s.buttons.map((b) => b.pressed), axes: s.axes.map((v) => (Math.abs(v) > 0.6 ? v : 0)) }, map: Array(STD_NAMES).fill(null) });
  };
  const wizSkip = () => wiz && setWiz({ ...wiz, step: wiz.step + 1 });
  const wizJson = useMemo(() => {
    if (!wiz || !s) return "";
    const obj: Record<string, string | null> = {};
    for (let i = 0; i < STD_NAMES; i++) obj[STD_KEYS[i]] = wiz.map[i];
    return JSON.stringify({ id: s.id, vendor: info?.vendor ?? null, product: info?.product ?? null, buttons: obj, axes: { leftX: "a0", leftY: "a1", rightX: "a2", rightY: "a3" } }, null, 2);
  }, [wiz, s, info, t]);

  if (supported === false) return <ErrorText variant="panel" title={t.unsupportedTitle} msg={t.unsupported} />;

  if (!s || !m) {
    return (
      <EmptyState icon={<Target size={20} aria-hidden="true" />} title={t.emptyTitle}>
        <p>{t.emptyBody}</p>
        <p className="mt-2 text-text-tertiary">{t.emptyHint}</p>
      </EmptyState>
    );
  }

  const circ = [m.circ[0].result(), m.circ[1].result()];
  const sticks = [0, 1].map((k) => {
    const x = s.axes[k * 2] ?? 0,
      y = s.axes[k * 2 + 1] ?? 0;
    const [ox, oy] = applyDeadzone(x, y, dz);
    return { x, y, r: Math.hypot(x, y), ang: ((Math.atan2(-y, x) * 180) / Math.PI + 360) % 360, ox, oy };
  });
  const pct = (v: number) => `${(v * 100).toFixed(1)}%`;
  const triggers = std ? [6, 7] : [];

  const buttonRows = s.buttons.map((b, i) => ({ i, b }));
  const axisRows = s.axes.map((v, i) => ({ i, v }));

  return (
    <div className="space-y-4">
      {pads.length > 1 && (
        <ChipGroup
          label={t.pickPad}
          value={s.index}
          onChange={(v) => setSel(v)}
          options={pads.map((p) => ({ value: p.index, label: fmt(t.padN, { n: p.index + 1, name: parsePadId(p.id).name.slice(0, 28) }) }))}
        />
      )}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
        <div className="panel space-y-3 p-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="min-w-0 truncate text-sm font-semibold text-text-primary" dir="auto" title={s.id}>
              {info?.name}
            </h2>
            <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-medium", std ? "bg-semantic-success-muted text-semantic-success-muted-foreground" : "bg-semantic-warning-muted text-semantic-warning-muted-foreground")}>{std ? t.mapStandard : t.mapRaw}</span>
          </div>
          <PadDiagram s={s} label={t.diagramLabel} />
          {!std && <p className="text-xs text-text-secondary">{t.rawHint}</p>}
          <KeyValue
            layout="grid"
            items={[
              [t.kvButtons, String(s.buttons.length)],
              [t.kvAxes, String(s.axes.length)],
              [t.kvVendor, info?.vendor ? <span dir="ltr">{`${info.vendor}:${info.product}`}</span> : "-"],
              [t.kvRumble, s.hasRumble ? (s.effects?.join(", ") ?? t.yes) : t.no],
            ]}
          />
        </div>

        <div className="panel space-y-3 p-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-text-primary">{t.sticks}</h2>
            <Button variant="ghost" size="sm" onClick={resetMeters}>
              <RotateCcw size={14} aria-hidden="true" />
              {t.resetPlots}
            </Button>
          </div>
          <div className="grid grid-cols-2 gap-2">
            {[0, 1].map((k) => (
              <div key={k} className="min-w-0 text-center">
                <div className="text-xs font-medium text-text-secondary">{k === 0 ? t.leftStick : t.rightStick}</div>
                <StickPlot x={sticks[k].x} y={sticks[k].y} meter={m.circ[k]} trail={m.trail[k]} dz={dz} size={150} label={fmt(t.stickPlotLabel, { x: sticks[k].x.toFixed(2), y: sticks[k].y.toFixed(2) })} />
                <div className="mt-1 space-y-0.5 text-[11px] tabular-nums text-text-secondary" dir="ltr">
                  <div>{`x ${sticks[k].x.toFixed(3)}  y ${sticks[k].y.toFixed(3)}`}</div>
                  <div>{`r ${sticks[k].r.toFixed(3)}  ${sticks[k].ang.toFixed(0)}°`}</div>
                </div>
                <div className="mt-1 text-[11px] text-text-tertiary">{circ[k].coverage > 0.6 ? fmt(t.circError, { e: pct(circ[k].error) }) : fmt(t.circRoll, { p: Math.round(circ[k].coverage * 100) })}</div>
              </div>
            ))}
          </div>
          <Slider label={t.deadzone} min={0} max={0.4} step={0.01} value={dz} onChange={setDz} showValue formatValue={(v) => v.toFixed(2)} />
          <p className="text-xs text-text-tertiary">{t.circHint}</p>
        </div>
      </div>

      {triggers.length > 0 && (
        <div className="panel grid gap-3 p-4 sm:grid-cols-2">
          {triggers.map((i) => (
            <div key={i}>
              <div className="mb-1 flex justify-between text-xs text-text-secondary">
                <span>{i === 6 ? t.leftTrigger : t.rightTrigger}</span>
                <span className="tabular-nums" dir="ltr">
                  {pct(s.buttons[i]?.value ?? 0)}
                </span>
              </div>
              <div className="h-3 overflow-hidden rounded-full bg-surface-section">
                <div className="h-full rounded-full bg-brand-primary" style={{ width: `${(s.buttons[i]?.value ?? 0) * 100}%` }} />
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="panel space-y-3 p-4">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-text-primary">
            <Target size={16} aria-hidden="true" />
            {t.driftTitle}
          </h2>
          <p className="text-xs text-text-secondary">{t.driftBody}</p>
          <Button variant="primary" size="sm" onClick={startDrift} disabled={driftLeft > 0 && !driftRes}>
            {driftLeft > 0 && !driftRes ? fmt(t.driftRunning, { s: driftLeft }) : t.driftStart}
          </Button>
          {driftRes && (
            <MiniStats
              items={[
                [t.leftStick, driftRes.left.max.toFixed(3), fmt(t.dzSuggest, { d: driftRes.left.deadzone.toFixed(2) })],
                [t.rightStick, driftRes.right.max.toFixed(3), fmt(t.dzSuggest, { d: driftRes.right.deadzone.toFixed(2) })],
              ]}
            />
          )}
          {driftRes && <p className="text-xs text-text-tertiary">{Math.max(driftRes.left.max, driftRes.right.max) > 0.15 ? t.driftBad : t.driftOk}</p>}
        </div>

        <div className="panel space-y-3 p-4">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-text-primary">
            <Activity size={16} aria-hidden="true" />
            {t.pollTitle}
          </h2>
          <p className="text-xs text-text-secondary">{t.pollBody}</p>
          <Button variant="primary" size="sm" onClick={measurePoll} disabled={poll.state === "run"}>
            {poll.state === "run" ? fmt(t.pollRunning, { s: poll.left }) : t.pollStart}
          </Button>
          {poll.state === "done" && poll.res === "none" && <p className="text-xs text-semantic-warning">{t.pollNone}</p>}
          {poll.state === "done" && poll.res && poll.res !== "none" && (
            <MiniStats
              items={[
                [t.pollHz, `${Math.round(poll.res.hz)} Hz`],
                [t.pollInterval, `${poll.res.meanMs.toFixed(2)} ms`],
                [t.pollJitter, `${poll.res.jitterMs.toFixed(2)} ms`],
              ]}
            />
          )}
          {poll.state === "done" && <p className="text-xs text-text-tertiary">{t.pollNote}</p>}
        </div>

        <div className="panel space-y-3 p-4">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-text-primary">
            <Zap size={16} aria-hidden="true" />
            {t.rumbleTitle}
          </h2>
          {s.hasRumble ? (
            <>
              <Slider label={t.rumbleStrong} min={0} max={1} step={0.05} value={rumble.strong} onChange={(v) => setRumble((r) => ({ ...r, strong: v }))} showValue formatValue={(v) => `${Math.round(v * 100)}%`} />
              <Slider label={t.rumbleWeak} min={0} max={1} step={0.05} value={rumble.weak} onChange={(v) => setRumble((r) => ({ ...r, weak: v }))} showValue formatValue={(v) => `${Math.round(v * 100)}%`} />
              <Slider label={t.rumbleDuration} min={100} max={3000} step={100} value={rumble.ms} onChange={(v) => setRumble((r) => ({ ...r, ms: v }))} showValue formatValue={(v) => `${v} ms`} />
              <div className="flex flex-wrap gap-2">
                <Button variant="primary" size="sm" onClick={() => playRumble("dual-rumble")}>
                  {t.rumblePlay}
                </Button>
                {s.effects?.includes("trigger-rumble") && (
                  <>
                    <Button variant="secondary" size="sm" onClick={() => playRumble("trigger-rumble", "l")}>
                      {t.rumbleLT}
                    </Button>
                    <Button variant="secondary" size="sm" onClick={() => playRumble("trigger-rumble", "r")}>
                      {t.rumbleRT}
                    </Button>
                  </>
                )}
                <Button variant="ghost" size="sm" onClick={stopRumble}>
                  {t.rumbleStop}
                </Button>
              </div>
              <ErrorText msg={rumbleErr ?? undefined} />
            </>
          ) : (
            <p className="text-xs text-text-secondary">{t.rumbleNone}</p>
          )}
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <DataTable
          title={t.buttonsTitle}
          dense
          maxHeight="26rem"
          rows={buttonRows}
          rowKey={(r) => r.i}
          rowClassName={(r) => (r.b.pressed ? "bg-brand-primary-light/60" : undefined)}
          columns={[
            { header: "#", render: (r) => <span dir="ltr">{r.i}</span> },
            { header: t.colName, render: (r) => btnName(r.i) },
            {
              header: t.colValue,
              render: (r) => (
                <div className="flex min-w-28 items-center gap-2">
                  <div className="h-2 flex-1 overflow-hidden rounded-full bg-surface-section">
                    <div className="h-full bg-brand-primary" style={{ width: `${r.b.value * 100}%` }} />
                  </div>
                  <span className="w-9 text-end text-xs tabular-nums" dir="ltr">
                    {r.b.value.toFixed(2)}
                  </span>
                </div>
              ),
            },
            { header: t.colPresses, render: (r) => <span dir="ltr">{m.presses[r.i] ?? 0}</span> },
          ]}
        />
        <DataTable
          title={t.axesTitle}
          dense
          maxHeight="26rem"
          rows={axisRows}
          rowKey={(r) => r.i}
          columns={[
            { header: "#", render: (r) => <span dir="ltr">{r.i}</span> },
            { header: t.colName, render: (r) => axisName(r.i) },
            {
              header: t.colValue,
              render: (r) => (
                <div className="flex min-w-32 items-center gap-2" dir="ltr">
                  <div className="relative h-2 flex-1 overflow-hidden rounded-full bg-surface-section">
                    <div className="absolute inset-y-0 bg-brand-primary" style={{ left: `${50 + Math.min(0, r.v) * 50}%`, width: `${Math.abs(r.v) * 50}%` }} />
                    <div className="absolute inset-y-0 left-1/2 w-px bg-border-strong" />
                  </div>
                  <span className="w-12 text-end text-xs tabular-nums">{r.v.toFixed(3)}</span>
                </div>
              ),
            },
          ]}
        />
      </div>

      <Disclosure summary={t.wizTitle}>
        <div className="space-y-3 p-4">
          <p className="text-sm text-text-secondary">{t.wizBody}</p>
          {!wiz && (
            <Button variant="primary" size="sm" onClick={startWizard}>
              {t.wizStart}
            </Button>
          )}
          {wiz && wiz.step < STD_NAMES && (
            <div className="flex flex-wrap items-center gap-3 rounded-xl border border-brand-primary bg-brand-primary-light/40 p-3" aria-live="polite">
              <span className="text-sm font-medium text-text-primary">{fmt(t.wizPress, { name: t[`btn${wiz.step}`], n: wiz.step + 1, total: STD_NAMES })}</span>
              <Button variant="secondary" size="sm" onClick={wizSkip}>
                {t.wizSkip}
              </Button>
              <Button variant="ghost" size="sm" onClick={() => setWiz(null)}>
                {t.wizCancel}
              </Button>
            </div>
          )}
          {wiz && (
            <DataTable
              dense
              framed
              maxHeight="20rem"
              rows={Array.from({ length: STD_NAMES }, (_, i) => ({ i }))}
              rowKey={(r) => r.i}
              rowClassName={(r) => (r.i === wiz.step ? "bg-brand-primary-light/60" : undefined)}
              columns={[
                { header: t.colControl, render: (r) => t[`btn${r.i}`] },
                { header: t.colMapped, render: (r) => <span dir="ltr">{wiz.map[r.i] ?? (r.i < wiz.step ? t.wizSkipped : "-")}</span> },
              ]}
            />
          )}
          {wiz && wiz.step >= STD_NAMES && (
            <div className="flex flex-wrap gap-2">
              <CopyButton text={wizJson} c={c} label={t.wizCopy} />
              <Button variant="secondary" size="sm" onClick={() => download(wizJson, "gamepad-mapping.json", "application/json")}>
                <Download size={14} aria-hidden="true" />
                {c.download}
              </Button>
              <Button variant="ghost" size="sm" onClick={startWizard}>
                {t.wizAgain}
              </Button>
            </div>
          )}
        </div>
      </Disclosure>
    </div>
  );
}
