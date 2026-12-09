"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, Flag, Folder, Plus, Redo2, Trash2, Undo2 } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { DatePicker } from "@/components/ui/DatePicker";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Switch } from "@/components/ui/Switch";
import { ChipGroup, ColorField, InspectorHint, InspectorSection, Panel, PaneHeader, Segmented, SwatchRow, fmt, useUndo, type ToolProps } from "./kit";
import { dayNum, isoDay, today as todayNum } from "./_kit-diagram/dates";
import { DiagramExport } from "./_kit-diagram/DiagramExport";
import { conflicts, durFrom, endDay, GANTT_COLS, renderGantt, rowsToTasks, schedule, spans, tasksToRows, type GanttDoc, type GTask, type Zoom } from "./_kit-diagram/gantt";
import { useDiagramTheme } from "./_kit-diagram/hooks";
import { useHashShare } from "./_kit-diagram/share";
import { parseTable, tableToCsv } from "./_kit-diagram/table";
import { PALETTE_IDS, PALETTES, type PaletteId, type Surface } from "./_kit-diagram/theme";

type Doc = GanttDoc & { surface: Surface; palette: PaletteId };

const newId = () => Math.random().toString(36).slice(2, 9);
const SETTINGS: Omit<Doc, "tasks" | "title"> = { zoom: "day", workdays: false, autoSchedule: true, showToday: true, showDates: true, showProgress: true, surface: "auto", palette: "site" };

type SampleRow = [name: string, offset: number, dur: number, deps: number[], parent: number | null, kind?: GTask["kind"], progress?: number];
const SAMPLES: Record<string, { title: string; rows: SampleRow[]; workdays?: boolean }> = {
  website: {
    title: "Website launch",
    workdays: true,
    rows: [
      ["Plan", 0, 0, [], null, "group"],
      ["Kickoff", 0, 0, [], 1, "milestone"],
      ["Research and sitemap", 0, 3, [2], 1, "task", 100],
      ["Wireframes", 3, 4, [3], 1, "task", 60],
      ["Build", 0, 0, [], null, "group"],
      ["Visual design", 7, 5, [4], 5, "task", 20],
      ["Front end", 12, 8, [6], 5, "task"],
      ["Content", 7, 6, [4], 5, "task"],
      ["Testing", 20, 4, [7, 8], null, "task"],
      ["Launch", 24, 0, [9], null, "milestone"],
    ],
  },
  event: {
    title: "Conference",
    rows: [
      ["Book venue", 0, 5, [], null, "task", 100],
      ["Invite speakers", 2, 14, [], null, "task", 50],
      ["Open tickets", 5, 0, [1], null, "milestone"],
      ["Marketing", 5, 21, [3], null, "task", 10],
      ["Catering", 16, 6, [2], null, "task"],
      ["Event day", 30, 1, [4, 5], null, "task"],
    ],
  },
  renovation: {
    title: "Kitchen renovation",
    rows: [
      ["Design and quotes", 0, 10, [], null, "task", 100],
      ["Order cabinets", 10, 1, [1], null, "milestone"],
      ["Demolition", 14, 3, [1], null, "task"],
      ["Plumbing and wiring", 17, 5, [3], null, "task"],
      ["Install cabinets", 25, 4, [2, 4], null, "task"],
      ["Worktops and tiles", 29, 5, [5], null, "task"],
      ["Paint", 34, 3, [6], null, "task"],
    ],
  },
};

function fromSample(id: string, keep?: Partial<Doc>): Doc {
  const s = SAMPLES[id] ?? SAMPLES.website;
  const base = todayNum() - 3;
  const ids = s.rows.map(() => newId());
  const tasks: GTask[] = s.rows.map(([name, off, dur, deps, parent, kind = "task", progress = 0], i) => ({
    id: ids[i],
    name,
    start: kind === "group" ? "" : isoDay(base + off),
    dur: kind === "task" ? dur : 0,
    progress,
    deps: deps.map((d) => ids[d - 1]),
    parent: parent ? ids[parent - 1] : "",
    kind,
    color: "",
  }));
  const doc: Doc = { ...SETTINGS, ...keep, title: s.title, workdays: !!s.workdays, tasks };
  return { ...doc, tasks: schedule(doc) };
}

function validate(raw: unknown): Doc | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Partial<Doc>;
  if (!Array.isArray(r.tasks)) return null;
  const tasks: GTask[] = r.tasks.slice(0, 1000).map((x) => {
    const t = (x ?? {}) as Partial<GTask>;
    const kind = t.kind === "group" || t.kind === "milestone" ? t.kind : "task";
    return {
      id: String(t.id ?? newId()),
      name: String(t.name ?? ""),
      start: dayNum(String(t.start ?? "")) != null ? String(t.start) : "",
      dur: Math.max(0, Math.min(3650, Math.round(Number(t.dur) || 0))),
      progress: Math.max(0, Math.min(100, Number(t.progress) || 0)),
      deps: Array.isArray(t.deps) ? t.deps.map(String) : [],
      parent: String(t.parent ?? ""),
      kind,
      color: /^#[0-9a-f]{6}$/i.test(String(t.color)) ? String(t.color) : "",
      collapsed: !!t.collapsed,
    };
  });
  const zooms: Zoom[] = ["day", "week", "month"];
  return {
    ...SETTINGS,
    title: String(r.title ?? ""),
    zoom: zooms.includes(r.zoom as Zoom) ? (r.zoom as Zoom) : "day",
    workdays: !!r.workdays,
    autoSchedule: r.autoSchedule !== false,
    showToday: r.showToday !== false,
    showDates: r.showDates !== false,
    showProgress: r.showProgress !== false,
    surface: (["auto", "light", "dark", "transparent"] as Surface[]).includes(r.surface as Surface) ? (r.surface as Surface) : "auto",
    palette: PALETTE_IDS.includes(r.palette as PaletteId) ? (r.palette as PaletteId) : "site",
    tasks,
  };
}

const strip = (cols: string[]) => `linear-gradient(90deg, ${cols.slice(0, 5).map((c, i) => `${c} ${i * 20}% ${(i + 1) * 20}%`).join(", ")})`;

type Drag = { id: string; handle: "move" | "end" | "link"; x0: number; y0: number; start: number; end: number; dur: number; moved: boolean };

export default function GanttChartMaker({ t, c }: ToolProps) {
  const u = useUndo<Doc>(() => fromSample("website"));
  const doc = u.state;
  const [sel, setSel] = useState<string | null>(null);
  const [now, setNow] = useState<number | null>(null);
  const [link, setLink] = useState<{ x1: number; y1: number; x2: number; y2: number } | null>(null);
  const [importErr, setImportErr] = useState<string | null>(null);
  useEffect(() => setNow(todayNum()), []);
  const share = useHashShare(doc, (d) => u.reset(d), validate);
  const theme = useDiagramTheme(doc.surface, doc.palette);
  const scroller = useRef<HTMLDivElement>(null);
  const rightRef = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  /** Apply a change; with auto-scheduling on, dependents move after their predecessors. */
  const apply = (fn: (d: Doc) => Doc, merge?: string) =>
    u.set(
      (d) => {
        const next = fn(d);
        return next.autoSchedule ? { ...next, tasks: schedule(next) } : next;
      },
      merge ? { merge } : undefined,
    );
  const setTask = (id: string, patch: Partial<GTask>, merge?: string) => apply((d) => ({ ...d, tasks: d.tasks.map((x) => (x.id === id ? { ...x, ...patch } : x)) }), merge ? merge + id : undefined);

  const labels = useMemo(() => ({ task: t.colTask, start: t.colStart, days: t.colDays, today: t.today, months: t.months.split(","), week: "W" }), [t]);
  const view = useMemo(() => renderGantt(doc, theme, labels, now, sel), [doc, theme, labels, now, sel]);
  const exportView = useMemo(() => renderGantt(doc, theme, labels, now, null), [doc, theme, labels, now]);
  const sp = useMemo(() => spans(doc), [doc]);
  const broken = useMemo(() => conflicts(doc, sp), [doc, sp]);
  const rowNum = new Map(doc.tasks.map((x, i) => [x.id, i + 1]));

  // Scroll so today (or the first task) is in view when the zoom changes.
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const first = Math.min(...[...sp.values()].map((s) => s.s));
    const target = Number.isFinite(first) ? first : (now ?? view.day0);
    el.scrollLeft = Math.max(0, (target - view.day0) * view.px - 40);
    // Only on zoom changes and first render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc.zoom]);

  const local = (e: { clientX: number; clientY: number }) => {
    const r = rightRef.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  const onDown = (e: React.PointerEvent) => {
    const el = (e.target as Element).closest("[data-task]");
    if (!el) return;
    const id = el.getAttribute("data-task")!;
    const handle = el.getAttribute("data-handle") as Drag["handle"] | "row" | null;
    const task = doc.tasks.find((x) => x.id === id);
    setSel(id);
    if (!task || !handle || handle === "row" || task.kind === "group") return;
    const s = sp.get(id);
    if (!s) return;
    e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    drag.current = { id, handle: task.kind === "milestone" && handle !== "link" ? "move" : handle, x0: e.clientX, y0: e.clientY, start: s.s, end: s.e, dur: task.dur, moved: false };
    if (handle === "link") {
      const p = local(e);
      setLink({ x1: p.x, y1: p.y, x2: p.x, y2: p.y });
    }
  };
  const onMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const delta = Math.round((e.clientX - d.x0) / view.px);
    if (Math.abs(e.clientX - d.x0) > 3) d.moved = true;
    if (d.handle === "link") {
      const p = local(e);
      setLink((l) => (l ? { ...l, x2: p.x, y2: p.y } : l));
    } else if (d.handle === "move") setTask(d.id, { start: isoDay(d.start + delta) }, "drag");
    else if (d.handle === "end") setTask(d.id, { dur: Math.max(1, durFrom(d.start, d.end + delta, doc.workdays)) }, "drag");
  };
  const onUp = (e: React.PointerEvent) => {
    const d = drag.current;
    drag.current = null;
    u.commit();
    if (d?.handle === "link") {
      setLink(null);
      const target = document.elementFromPoint(e.clientX, e.clientY)?.closest("[data-task]")?.getAttribute("data-task");
      if (target && target !== d.id) {
        const tk = doc.tasks.find((x) => x.id === target);
        if (tk && tk.kind !== "group" && !tk.deps.includes(d.id)) setTask(target, { deps: [...tk.deps, d.id] });
      }
    }
  };

  const onLeftClick = (e: React.MouseEvent) => {
    const id = (e.target as Element).closest("[data-task]")?.getAttribute("data-task");
    if (!id) return;
    const task = doc.tasks.find((x) => x.id === id);
    if (task?.kind === "group") u.set((d) => ({ ...d, tasks: d.tasks.map((x) => (x.id === id ? { ...x, collapsed: !x.collapsed } : x)) }));
    setSel(id);
  };

  const addTask = (kind: GTask["kind"]) => {
    const id = newId();
    const selTask = doc.tasks.find((x) => x.id === sel);
    const after = selTask ? sp.get(selTask.id) : null;
    const lastEnd = Math.max(...[...sp.values()].map((s) => s.e), now ?? todayNum());
    const start = after ? after.e + 1 : lastEnd + 1;
    const task: GTask = { id, name: kind === "group" ? t.newGroup : kind === "milestone" ? t.newMilestone : t.newTask, start: kind === "group" ? "" : isoDay(start), dur: kind === "task" ? 3 : 0, progress: 0, deps: selTask && selTask.kind !== "group" && kind !== "group" ? [selTask.id] : [], parent: selTask ? (selTask.kind === "group" ? selTask.id : selTask.parent) : "", kind, color: "" };
    const at = selTask ? doc.tasks.indexOf(selTask) + 1 : doc.tasks.length;
    apply((d) => ({ ...d, tasks: [...d.tasks.slice(0, at), task, ...d.tasks.slice(at)] }));
    setSel(id);
  };
  const remove = (id: string) => {
    apply((d) => ({ ...d, tasks: d.tasks.filter((x) => x.id !== id).map((x) => ({ ...x, parent: x.parent === id ? doc.tasks.find((g) => g.id === id)?.parent ?? "" : x.parent, deps: x.deps.filter((dd) => dd !== id) })) }));
    setSel(null);
  };
  const move = (i: number, by: number) =>
    u.set((d) => {
      const arr = [...d.tasks];
      const j = i + by;
      if (j < 0 || j >= arr.length) return d;
      [arr[i], arr[j]] = [arr[j], arr[i]];
      return { ...d, tasks: arr };
    });
  /** Indent: put the task in the nearest group above it. Outdent: move it to its group's parent. */
  const indent = (i: number, dir: 1 | -1) => {
    const task = doc.tasks[i];
    if (dir === -1) {
      const p = doc.tasks.find((x) => x.id === task.parent);
      return apply((d) => ({ ...d, tasks: d.tasks.map((x) => (x.id === task.id ? { ...x, parent: p?.parent ?? "" } : x)) }));
    }
    const above = doc.tasks.slice(0, i).reverse().find((x) => x.kind === "group" && x.id !== task.id);
    if (above) apply((d) => ({ ...d, tasks: d.tasks.map((x) => (x.id === task.id ? { ...x, parent: above.id } : x)) }));
  };
  const setDeps = (id: string, text: string) => {
    const ids = text
      .split(/[\s,;]+/)
      .map((n) => doc.tasks[Number(n) - 1]?.id)
      .filter((x): x is string => !!x && x !== id);
    setTask(id, { deps: [...new Set(ids)] }, "deps");
  };

  const importCsv = async (f: File | undefined) => {
    if (!f) return;
    setImportErr(null);
    const tb = parseTable(await f.text());
    const tasks = tb ? rowsToTasks(tb, doc.workdays, newId) : [];
    if (!tasks.length) return setImportErr(t.importError);
    apply((d) => ({ ...d, tasks }));
    setSel(null);
  };

  const csv = tableToCsv({ cols: GANTT_COLS, rows: tasksToRows(doc) });
  const fileName = (doc.title || "gantt").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "gantt";

  return (
    <div className="min-w-0 space-y-4">
      <ChipGroup label={t.examples} showLabel="inline" size="sm" onPick={(id) => (u.set(fromSample(id, { zoom: doc.zoom, surface: doc.surface, palette: doc.palette, showDates: doc.showDates })), setSel(null))} options={Object.keys(SAMPLES).map((k) => ({ value: k, label: t[`ex_${k}`] }))} />

      <div className="min-w-0 overflow-hidden rounded-2xl border border-border bg-surface-card shadow-card">
        <div className="flex flex-wrap items-center gap-2 border-b border-border px-3 py-2">
          <Segmented label={t.zoom} value={doc.zoom} onChange={(v: Zoom) => u.set((d) => ({ ...d, zoom: v }))} options={[{ value: "day", label: t.days }, { value: "week", label: t.weeks }, { value: "month", label: t.monthsLabel }]} size="sm" />
          <div className="flex items-center gap-0.5">
            <IconButton label={t.undo} size="sm" disabled={!u.canUndo} onClick={u.undo}>
              <Undo2 size={16} aria-hidden="true" />
            </IconButton>
            <IconButton label={t.redo} size="sm" disabled={!u.canRedo} onClick={u.redo}>
              <Redo2 size={16} aria-hidden="true" />
            </IconButton>
          </div>
          {broken.size > 0 && (
            <Button variant="secondary" size="sm" onClick={() => u.set((d) => ({ ...d, tasks: schedule(d) }))}>
              {fmt(t.fixConflicts, { n: broken.size })}
            </Button>
          )}
          <span className="ms-auto hidden text-xs text-text-tertiary sm:inline">{t.dragHint}</span>
        </div>
        <div ref={scroller} dir="ltr" className="relative max-h-[70vh] w-full overflow-auto [contain:inline-size]" style={{ background: theme.bg ?? undefined }}>
          <div className="flex w-max">
            <div className="sticky start-0 z-10 shrink-0 shadow-[1px_0_0_rgb(var(--fx-text-primary)/0.12)]" onClick={onLeftClick} dangerouslySetInnerHTML={{ __html: view.left }} />
            <div ref={rightRef} className="relative shrink-0 select-none" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
              <div dangerouslySetInnerHTML={{ __html: view.right }} />
              {link && (
                <svg className="pointer-events-none absolute inset-0" width={view.rightW} height={view.height} aria-hidden="true">
                  <path d={`M${link.x1} ${link.y1}L${link.x2} ${link.y2}`} stroke={theme.accent} strokeWidth="2" strokeDasharray="5 4" />
                  <circle cx={link.x2} cy={link.y2} r="4" fill={theme.accent} />
                </svg>
              )}
            </div>
          </div>
        </div>
      </div>

      <Panel className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <PaneHeader label={fmt(t.tasksCount, { n: doc.tasks.length })} />
          <div className="flex flex-wrap gap-1.5">
            <Button variant="primary" size="sm" className="gap-1.5" onClick={() => addTask("task")}>
              <Plus size={15} aria-hidden="true" />
              {t.addTask}
            </Button>
            <Button variant="secondary" size="sm" className="gap-1.5" onClick={() => addTask("milestone")}>
              <Flag size={15} aria-hidden="true" />
              {t.addMilestone}
            </Button>
            <Button variant="secondary" size="sm" className="gap-1.5" onClick={() => addTask("group")}>
              <Folder size={15} aria-hidden="true" />
              {t.addGroup}
            </Button>
            <Button variant="ghost" size="sm" onClick={() => fileRef.current?.click()}>
              {t.importCsv}
            </Button>
            <input
              ref={fileRef}
              type="file"
              accept=".csv,.tsv,.txt,text/csv"
              hidden
              onChange={(e) => {
                importCsv(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
          </div>
        </div>
        {importErr && <p className="text-sm text-semantic-error">{importErr}</p>}
        <div className="relative w-full overflow-x-auto [contain:inline-size]">
          <table className="w-full min-w-[760px] border-separate border-spacing-y-1 text-sm">
            <thead>
              <tr className="text-start text-xs text-text-tertiary">
                <th className="w-8 px-1 text-end font-medium">#</th>
                <th className="px-1 text-start font-medium">{t.colTask}</th>
                <th className="w-40 px-1 text-start font-medium">{t.colStart}</th>
                <th className="w-24 px-1 text-start font-medium">{t.colDays}</th>
                <th className="w-24 px-1 text-start font-medium">{t.colProgress}</th>
                <th className="w-28 px-1 text-start font-medium">{t.colDeps}</th>
                <th className="w-44 px-1">
                  <span className="sr-only">{t.actions}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {doc.tasks.map((task, i) => {
                const s = sp.get(task.id);
                const depth = (() => {
                  let n = 0,
                    p = task.parent;
                  while (p && n < 8) {
                    n++;
                    p = doc.tasks.find((x) => x.id === p)?.parent ?? "";
                  }
                  return n;
                })();
                const on = sel === task.id;
                return (
                  <tr key={task.id} className={on ? "bg-brand-primary-light/40" : ""} onFocus={() => setSel(task.id)}>
                    <td className="px-1 text-end text-xs tabular-nums text-text-muted">{i + 1}</td>
                    <td className="px-1">
                      <div className="flex items-center gap-1.5" style={{ paddingInlineStart: depth * 14 }}>
                        {task.kind === "milestone" && <Flag size={14} aria-hidden="true" className="shrink-0 text-text-tertiary" />}
                        {task.kind === "group" && <Folder size={14} aria-hidden="true" className="shrink-0 text-text-tertiary" />}
                        <Input aria-label={fmt(t.nameOf, { n: i + 1 })} dir="auto" value={task.name} onChange={(e) => setTask(task.id, { name: e.target.value }, "name")} className={task.kind === "group" ? "font-semibold" : ""} />
                      </div>
                    </td>
                    <td className="px-1">
                      {task.kind === "group" ? (
                        <span className="px-2 font-mono text-xs text-text-tertiary">{s ? isoDay(s.s) : ""}</span>
                      ) : (
                        <DatePicker aria-label={fmt(t.startOf, { n: i + 1 })} value={task.start} onChange={(v) => v && setTask(task.id, { start: v })} />
                      )}
                    </td>
                    <td className="px-1">
                      {task.kind === "task" ? (
                        <NumberField aria-label={fmt(t.daysOf, { n: i + 1 })} value={task.dur} min={1} max={3650} onChange={(v) => setTask(task.id, { dur: Math.max(1, v ?? 1) }, "dur")} />
                      ) : (
                        <span className="px-2 text-xs text-text-tertiary">{task.kind === "group" && s ? durFrom(s.s, s.e, doc.workdays) : "0"}</span>
                      )}
                    </td>
                    <td className="px-1">{task.kind === "task" && <NumberField aria-label={fmt(t.progressOf, { n: i + 1 })} value={task.progress} min={0} max={100} step={5} suffix="%" onChange={(v) => setTask(task.id, { progress: Math.max(0, Math.min(100, v ?? 0)) }, "prog")} />}</td>
                    <td className="px-1">
                      {task.kind !== "group" && (
                        <Input
                          aria-label={fmt(t.depsOf, { n: i + 1 })}
                          dir="ltr"
                          placeholder="-"
                          defaultValue={task.deps.map((d) => rowNum.get(d)).filter(Boolean).join(" ")}
                          key={task.deps.map((d) => rowNum.get(d)).join(" ")}
                          onBlur={(e) => setDeps(task.id, e.target.value)}
                          onKeyDown={(e) => e.key === "Enter" && setDeps(task.id, (e.target as HTMLInputElement).value)}
                        />
                      )}
                    </td>
                    <td className="px-1">
                      <div className="flex items-center justify-end gap-0.5">
                        <IconButton label={t.outdent} size="sm" disabled={!task.parent} onClick={() => indent(i, -1)}>
                          <ChevronLeft size={15} aria-hidden="true" className="rtl:rotate-180" />
                        </IconButton>
                        <IconButton label={t.indent} size="sm" disabled={!doc.tasks.slice(0, i).some((x) => x.kind === "group" && x.id !== task.parent)} onClick={() => indent(i, 1)}>
                          <ChevronRight size={15} aria-hidden="true" className="rtl:rotate-180" />
                        </IconButton>
                        <IconButton label={c.moveUp} size="sm" disabled={i === 0} onClick={() => move(i, -1)}>
                          <ArrowUp size={15} aria-hidden="true" />
                        </IconButton>
                        <IconButton label={c.moveDown} size="sm" disabled={i === doc.tasks.length - 1} onClick={() => move(i, 1)}>
                          <ArrowDown size={15} aria-hidden="true" />
                        </IconButton>
                        <IconButton label={c.remove} size="sm" variant="danger" onClick={() => remove(task.id)}>
                          <Trash2 size={15} aria-hidden="true" />
                        </IconButton>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {sel && doc.tasks.find((x) => x.id === sel) && (() => {
          const task = doc.tasks.find((x) => x.id === sel)!;
          return (
            <div className="flex flex-wrap items-end gap-3 rounded-xl border border-border bg-surface-section p-3">
              <Select size="sm" label={fmt(t.typeOf, { name: task.name || t.untitled })} value={task.kind} onChange={(v) => setTask(task.id, { kind: v as GTask["kind"], dur: v === "task" ? Math.max(1, task.dur || 1) : 0, start: v === "group" ? "" : task.start || isoDay(now ?? todayNum()) })} options={(["task", "milestone", "group"] as const).map((k) => ({ value: k, label: t[`kind_${k}`] }))} containerClassName="w-40" />
              <div className="w-56">
                <ColorField size="compact" label={t.color} value={task.color || "#888888"} onChange={(v) => setTask(task.id, { color: v }, "color")} />
              </div>
              {task.color && (
                <Button variant="ghost" size="sm" onClick={() => setTask(task.id, { color: "" })}>
                  {t.autoColor}
                </Button>
              )}
              {task.kind === "task" && sp.get(task.id) && <span className="pb-2 text-xs text-text-tertiary">{fmt(t.endsOn, { date: isoDay(endDay(sp.get(task.id)!.s, task.dur, doc.workdays)) })}</span>}
            </div>
          );
        })()}
        <InspectorHint>{t.depsHint}</InspectorHint>
      </Panel>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel className="space-y-5">
          <InspectorSection label={t.settings}>
            <Input label={t.title} dir="auto" value={doc.title} onChange={(e) => u.set((d) => ({ ...d, title: e.target.value }), { merge: "title" })} />
            <Switch label={t.autoSchedule} checked={doc.autoSchedule} onChange={(v) => apply((d) => ({ ...d, autoSchedule: v }))} />
            <Switch label={t.workdays} checked={doc.workdays} onChange={(v) => apply((d) => ({ ...d, workdays: v }))} />
            <Switch label={t.showToday} checked={doc.showToday} onChange={(v) => u.set((d) => ({ ...d, showToday: v }))} />
            <Switch label={t.showDates} checked={doc.showDates} onChange={(v) => u.set((d) => ({ ...d, showDates: v }))} />
            <Switch label={t.showProgress} checked={doc.showProgress} onChange={(v) => u.set((d) => ({ ...d, showProgress: v }))} />
          </InspectorSection>
          <InspectorSection label={t.style}>
            <SwatchRow
              label={t.palette}
              value={doc.palette}
              onChange={(v: PaletteId) => u.set((d) => ({ ...d, palette: v }))}
              options={PALETTE_IDS.map((id) => ({ value: id, label: t[`pal_${id}`], color: id === "site" ? strip([theme.accent, ...PALETTES.classic.slice(1)]) : id === "mono" ? strip(["#222", "#555", "#888", "#aaa", "#ccc"]) : strip(PALETTES[id]) }))}
            />
            <Segmented label={t.background} showLabel value={doc.surface} onChange={(v: Surface) => u.set((d) => ({ ...d, surface: v }))} options={[{ value: "auto", label: t.auto }, { value: "light", label: t.light }, { value: "dark", label: t.dark }]} />
          </InspectorSection>
        </Panel>
        <Panel className="space-y-3">
          <InspectorSection label={c.export ?? t.export}>
            <DiagramExport
              c={c}
              name={fileName}
              svg={() => exportView.combined}
              size={[exportView.leftW + exportView.rightW, exportView.height]}
              jpgBackground={theme.bg ?? "#ffffff"}
              code={[{ id: "csv", label: "CSV", code: csv, filename: `${fileName}.csv` }]}
              share={{ label: t.copyLink, done: t.linkCopied, url: share.shareUrl }}
              print={{ label: t.print, title: doc.title || "Gantt chart", landscape: true }}
            />
            <InspectorHint>{t.shareHint}</InspectorHint>
          </InspectorSection>
        </Panel>
      </div>
    </div>
  );
}
