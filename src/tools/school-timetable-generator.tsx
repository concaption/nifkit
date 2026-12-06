"use client";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Select } from "@/components/ui/Select";
import { TimePicker } from "@/components/ui/DatePicker";
import { Clock, Download, Plus, Print, Shuffle, Trash2 } from "@/components/icons";
import { Controls, Field, Segmented, download, fmt, type ToolProps } from "./kit";
import { toCsv } from "./_finance/num";
import { newId, useSaved } from "./_life-sc/store";
import { autoFill } from "./_life-sc/timetable";

type Period = { id: string; start: string; end: string; brk: boolean; label: string };
type Subject = { id: string; name: string; teacher: string; room: string; color: string; perWeek: string };
type Week = "mon-fri" | "mon-sat" | "sun-thu";
type State = { title: string; week: Week; periods: Period[]; subjects: Subject[]; grid: Record<string, string> };

const COLORS = ["#fde68a", "#bfdbfe", "#bbf7d0", "#fecaca", "#ddd6fe", "#fbcfe8", "#a5f3fc", "#fed7aa", "#d9f99d", "#e5e7eb"];
const WEEKS: Record<Week, number[]> = { "mon-fri": [1, 2, 3, 4, 5], "mon-sat": [1, 2, 3, 4, 5, 6], "sun-thu": [0, 1, 2, 3, 4] };

const add = (hhmm: string, min: number) => {
  const [h, m] = hhmm.split(":").map(Number);
  const x = (((h || 0) * 60 + (m || 0) + min) % 1440 + 1440) % 1440;
  return `${String(Math.floor(x / 60)).padStart(2, "0")}:${String(x % 60).padStart(2, "0")}`;
};

function initial(): State {
  const periods: Period[] = [];
  let s = "08:00";
  for (let i = 0; i < 7; i++) {
    if (i === 3) {
      periods.push({ id: `b${i}`, start: s, end: add(s, 30), brk: true, label: "" });
      s = add(s, 30);
    }
    periods.push({ id: `p${i}`, start: s, end: add(s, 45), brk: false, label: "" });
    s = add(s, 50);
  }
  return { title: "", week: "mon-fri", periods, subjects: [], grid: {} };
}

export default function SchoolTimetableGenerator({ t, c }: ToolProps) {
  const [st, setSt] = useSaved<State>("timetable", initial());
  const [len, setLen] = useState("45");
  const [msg, setMsg] = useState("");
  const set = (p: Partial<State>) => setSt((s) => ({ ...s, ...p }));
  const days = WEEKS[st.week];
  const dayName = (d: number, style: "long" | "short" = "long") => new Date(2024, 0, 7 + d).toLocaleDateString(undefined, { weekday: style });
  const subById = (id?: string) => st.subjects.find((x) => x.id === id);
  const classIds = st.periods.filter((p) => !p.brk).map((p) => p.id);

  const updP = (id: string, p: Partial<Period>) => set({ periods: st.periods.map((x) => (x.id === id ? { ...x, ...p } : x)) });
  const updS = (id: string, p: Partial<Subject>) => set({ subjects: st.subjects.map((x) => (x.id === id ? { ...x, ...p } : x)) });
  const addPeriod = (brk: boolean) => {
    const last = st.periods[st.periods.length - 1];
    const start = last ? add(last.end, brk ? 0 : 5) : "08:00";
    set({ periods: [...st.periods, { id: newId(), start, end: add(start, brk ? 20 : Math.max(5, Number(len) || 45)), brk, label: "" }] });
  };
  const addSubject = () => {
    if (st.subjects.length >= 30) return;
    set({ subjects: [...st.subjects, { id: newId(), name: "", teacher: "", room: "", color: COLORS[st.subjects.length % COLORS.length], perWeek: "4" }] });
  };
  const fill = (keepExisting: boolean) => {
    const subs = st.subjects.filter((s) => s.name.trim()).map((s) => ({ id: s.id, perWeek: Number(s.perWeek) || 0 }));
    if (!subs.length) return setMsg(t.needSubjects);
    const keep = keepExisting ? Object.fromEntries(Object.entries(st.grid).filter(([k, v]) => v && days.includes(Number(k.split("-")[0])) && classIds.includes(k.split("-").slice(1).join("-")))) : {};
    const r = autoFill(days, classIds, subs, Date.now() & 0xffffffff, keep);
    set({ grid: r.grid });
    setMsg(r.unplaced > 0 ? fmt(t.unplaced, { n: r.unplaced }) : fmt(t.filled, { n: Object.keys(r.grid).length }));
  };

  const label = (p: Period) => (p.brk ? p.label.trim() || t.break : "");
  const cellText = (s?: Subject) => (s ? [s.name, s.teacher, s.room].filter((x) => x.trim()).join(" · ") : "");
  const name = (st.title.trim() || t.defaultTitle).replace(/[\\/:*?"<>|]+/g, "-");

  const csv = () =>
    toCsv([
      [t.time, ...days.map((d) => dayName(d))],
      ...st.periods.map((p) => [`${p.start}-${p.end}`, ...days.map((d) => (p.brk ? label(p) : cellText(subById(st.grid[`${d}-${p.id}`]))))]),
    ]);

  const png = async () => {
    const colW = 170,
      timeW = 110,
      rowH = 56,
      head = 44,
      top = st.title.trim() ? 56 : 16,
      pad = 16;
    const W = pad * 2 + timeW + colW * days.length,
      H = top + head + rowH * st.periods.length + pad;
    const cv = document.createElement("canvas");
    const k = 2;
    cv.width = W * k;
    cv.height = H * k;
    const g = cv.getContext("2d")!;
    g.scale(k, k);
    g.fillStyle = "#ffffff";
    g.fillRect(0, 0, W, H);
    g.textBaseline = "middle";
    const font = "system-ui, -apple-system, Segoe UI, sans-serif";
    if (st.title.trim()) {
      g.fillStyle = "#111827";
      g.font = `600 22px ${font}`;
      g.fillText(st.title.trim(), pad, 32);
    }
    const fit = (s: string, w: number) => {
      if (g.measureText(s).width <= w) return s;
      while (s.length > 1 && g.measureText(s + "...").width > w) s = s.slice(0, -1);
      return s + "...";
    };
    g.strokeStyle = "#d1d5db";
    g.lineWidth = 1;
    days.forEach((d, i) => {
      const x = pad + timeW + i * colW;
      g.fillStyle = "#f3f4f6";
      g.fillRect(x, top, colW, head);
      g.fillStyle = "#111827";
      g.font = `600 14px ${font}`;
      g.fillText(fit(dayName(d), colW - 16), x + 8, top + head / 2);
    });
    st.periods.forEach((p, r) => {
      const y = top + head + r * rowH;
      g.fillStyle = "#374151";
      g.font = `12px ${font}`;
      g.fillText(`${p.start} - ${p.end}`, pad + 8, y + rowH / 2);
      if (p.brk) {
        g.fillStyle = "#f9fafb";
        g.fillRect(pad + timeW, y, colW * days.length, rowH);
        g.fillStyle = "#6b7280";
        g.font = `italic 13px ${font}`;
        g.fillText(label(p), pad + timeW + 8, y + rowH / 2);
      } else
        days.forEach((d, i) => {
          const s = subById(st.grid[`${d}-${p.id}`]);
          const x = pad + timeW + i * colW;
          if (s) {
            g.fillStyle = s.color;
            g.fillRect(x + 2, y + 2, colW - 4, rowH - 4);
            g.fillStyle = "#111827";
            g.font = `600 13px ${font}`;
            g.fillText(fit(s.name, colW - 16), x + 8, y + (s.teacher || s.room ? 20 : rowH / 2));
            if (s.teacher || s.room) {
              g.font = `11px ${font}`;
              g.fillStyle = "#374151";
              g.fillText(fit([s.teacher, s.room].filter(Boolean).join(" · "), colW - 16), x + 8, y + 38);
            }
          }
        });
    });
    for (let r = 0; r <= st.periods.length; r++) {
      const y = top + head + r * rowH;
      g.beginPath();
      g.moveTo(pad, y + 0.5);
      g.lineTo(W - pad, y + 0.5);
      g.stroke();
    }
    for (let i = 0; i <= days.length; i++) {
      const x = pad + timeW + i * colW;
      g.beginPath();
      g.moveTo(x + 0.5, top);
      g.lineTo(x + 0.5, H - pad);
      g.stroke();
    }
    g.strokeRect(pad + 0.5, top + 0.5, W - pad * 2 - 1, H - top - pad - 1);
    const blob = await new Promise<Blob | null>((res) => cv.toBlob(res, "image/png"));
    if (blob) download(blob, `${name}.png`);
  };

  const print = () => {
    const esc = (s: string) => s.replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]!);
    const rows = st.periods
      .map(
        (p) =>
          `<tr><th>${esc(`${p.start} - ${p.end}`)}</th>${
            p.brk
              ? `<td class="b" colspan="${days.length}">${esc(label(p))}</td>`
              : days
                  .map((d) => {
                    const s = subById(st.grid[`${d}-${p.id}`]);
                    return s ? `<td style="background:${esc(s.color)}"><b>${esc(s.name)}</b><br><small>${esc([s.teacher, s.room].filter(Boolean).join(" · "))}</small></td>` : "<td></td>";
                  })
                  .join("")
          }</tr>`,
      )
      .join("");
    const html = `<!doctype html><html dir="${document.documentElement.dir || "ltr"}"><head><meta charset="utf-8"><title>${esc(name)}</title><style>body{font-family:system-ui,sans-serif;margin:20px;color:#111}table{border-collapse:collapse;width:100%;table-layout:fixed}th,td{border:1px solid #bbb;padding:6px;font-size:12px;vertical-align:top;-webkit-print-color-adjust:exact;print-color-adjust:exact}thead th{background:#f3f4f6}td.b{background:#f9fafb;font-style:italic;color:#555}@page{size:landscape}</style></head><body>${st.title.trim() ? `<h1 style="font-size:20px">${esc(st.title)}</h1>` : ""}<table><thead><tr><th style="width:110px">${esc(t.time)}</th>${days.map((d) => `<th>${esc(dayName(d))}</th>`).join("")}</tr></thead><tbody>${rows}</tbody></table></body></html>`;
    const f = document.createElement("iframe");
    f.setAttribute("aria-hidden", "true");
    f.style.cssText = "position:fixed;inset-inline-end:0;bottom:0;width:0;height:0;border:0;";
    document.body.appendChild(f);
    f.contentDocument!.open();
    f.contentDocument!.write(html);
    f.contentDocument!.close();
    setTimeout(() => {
      f.contentWindow?.focus();
      f.contentWindow?.print();
      setTimeout(() => f.remove(), 1000);
    }, 100);
  };

  const subOptions = [{ value: "", label: t.empty }, ...st.subjects.filter((s) => s.name.trim()).map((s) => ({ value: s.id, label: s.name }))];

  return (
    <div className="space-y-4">
      <Controls>
        <Field label={t.title} htmlFor="tt-title" className="w-full sm:w-72">
          <input id="tt-title" className="field" value={st.title} placeholder={t.titlePh} onChange={(e) => set({ title: e.target.value })} dir="auto" />
        </Field>
        <Field label={t.week}>
          <Segmented size="field" value={st.week} onChange={(w) => set({ week: w })} label={t.week} options={[{ value: "mon-fri", label: t.monFri }, { value: "mon-sat", label: t.monSat }, { value: "sun-thu", label: t.sunThu }]} />
        </Field>
      </Controls>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="panel space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm font-medium text-text-primary">{t.periods}</span>
            <div className="flex items-center gap-2">
              <label className="text-xs text-text-secondary" htmlFor="tt-len">
                {t.length}
              </label>
              <input id="tt-len" className="field h-8 w-16 text-center" inputMode="numeric" dir="ltr" value={len} onChange={(e) => setLen(e.target.value.replace(/\D/g, ""))} />
            </div>
          </div>
          {st.periods.map((p, i) => (
            <div key={p.id} className="flex flex-wrap items-end gap-2">
              <span className="w-6 pb-2.5 text-xs text-text-tertiary tabular-nums">{p.brk ? "" : st.periods.slice(0, i + 1).filter((x) => !x.brk).length}</span>
              <TimePicker aria-label={t.start} value={p.start} onChange={(v) => updP(p.id, { start: v })} className="w-28" size="sm" />
              <TimePicker aria-label={t.end} value={p.end} onChange={(v) => updP(p.id, { end: v })} className="w-28" size="sm" />
              {p.brk && <input aria-label={t.breakName} className="field h-9 min-w-0 flex-1 basis-24" placeholder={t.break} value={p.label} onChange={(e) => updP(p.id, { label: e.target.value })} dir="auto" />}
              <IconButton label={c.remove} variant="danger" size="sm" className="mb-1" onClick={() => set({ periods: st.periods.filter((x) => x.id !== p.id) })}>
                <Trash2 size={15} aria-hidden="true" />
              </IconButton>
            </div>
          ))}
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="secondary" className="gap-1.5" onClick={() => addPeriod(false)} disabled={st.periods.length >= 16}>
              <Plus size={15} aria-hidden="true" />
              {t.addPeriod}
            </Button>
            <Button size="sm" variant="ghost" className="gap-1.5" onClick={() => addPeriod(true)} disabled={st.periods.length >= 16}>
              <Clock size={15} aria-hidden="true" />
              {t.addBreak}
            </Button>
          </div>
        </div>

        <div className="panel space-y-3">
          <span className="text-sm font-medium text-text-primary">{t.subjects}</span>
          {st.subjects.length === 0 && <p className="text-sm text-text-tertiary">{t.noSubjects}</p>}
          {st.subjects.map((s) => (
            <div key={s.id} className="grid grid-cols-[auto_minmax(0,1fr)_minmax(0,1fr)_auto] items-center gap-2 sm:grid-cols-[auto_minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,0.7fr)_3.5rem_auto]">
              <input type="color" className="color-input h-9 w-9" aria-label={t.color} value={s.color} onChange={(e) => updS(s.id, { color: e.target.value })} />
              <input aria-label={t.subject} className="field h-9" placeholder={t.subject} value={s.name} onChange={(e) => updS(s.id, { name: e.target.value })} dir="auto" />
              <input aria-label={t.teacher} className="field h-9" placeholder={t.teacher} value={s.teacher} onChange={(e) => updS(s.id, { teacher: e.target.value })} dir="auto" />
              <input aria-label={t.room} className="field h-9 max-sm:hidden" placeholder={t.room} value={s.room} onChange={(e) => updS(s.id, { room: e.target.value })} dir="auto" />
              <input aria-label={t.perWeek} title={t.perWeek} className="field h-9 text-center max-sm:hidden" inputMode="numeric" dir="ltr" value={s.perWeek} onChange={(e) => updS(s.id, { perWeek: e.target.value.replace(/\D/g, "") })} />
              <IconButton label={c.remove} variant="danger" size="sm" onClick={() => set({ subjects: st.subjects.filter((x) => x.id !== s.id) })}>
                <Trash2 size={15} aria-hidden="true" />
              </IconButton>
            </div>
          ))}
          <p className="text-xs text-text-tertiary">{t.subjectsHint}</p>
          <Button size="sm" variant="secondary" className="gap-1.5" onClick={addSubject}>
            <Plus size={15} aria-hidden="true" />
            {t.addSubject}
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant="primary" className="gap-1.5" onClick={() => fill(false)}>
          <Shuffle size={15} aria-hidden="true" />
          {t.autoFill}
        </Button>
        <Button size="sm" variant="secondary" onClick={() => fill(true)}>
          {t.fillGaps}
        </Button>
        <Button size="sm" variant="ghost" onClick={() => (set({ grid: {} }), setMsg(""))}>
          {t.clearGrid}
        </Button>
        <span className="flex-1" />
        <Button size="sm" variant="secondary" className="gap-1.5" onClick={png}>
          <Download size={15} aria-hidden="true" />
          PNG
        </Button>
        <Button size="sm" variant="secondary" className="gap-1.5" onClick={() => download(csv(), `${name}.csv`, "text/csv;charset=utf-8")}>
          <Download size={15} aria-hidden="true" />
          CSV
        </Button>
        <Button size="sm" variant="secondary" className="gap-1.5" onClick={print}>
          <Print size={15} aria-hidden="true" />
          {t.print}
        </Button>
      </div>
      {msg && (
        <p className="text-sm text-text-secondary" aria-live="polite">
          {msg}
        </p>
      )}

      <div className="panel overflow-auto p-0">
        <table className="w-full min-w-[640px] table-fixed border-collapse text-sm">
          <thead>
            <tr className="bg-surface-section">
              <th scope="col" className="w-28 px-3 py-2 text-start font-medium text-text-secondary">
                {t.time}
              </th>
              {days.map((d) => (
                <th key={d} scope="col" className="px-2 py-2 text-start font-medium text-text-primary">
                  {dayName(d)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {st.periods.map((p) => (
              <tr key={p.id} className="border-t border-border">
                <th scope="row" className="px-3 py-2 text-start text-xs font-normal text-text-secondary tabular-nums" dir="ltr">
                  {p.start} - {p.end}
                </th>
                {p.brk ? (
                  <td colSpan={days.length} className="bg-surface-section px-3 py-2 text-xs italic text-text-tertiary">
                    {label(p)}
                  </td>
                ) : (
                  days.map((d) => {
                    const key = `${d}-${p.id}`;
                    const s = subById(st.grid[key]);
                    return (
                      <td key={d} className="p-1 align-top">
                        <div className="rounded-lg" style={s ? { background: s.color } : undefined}>
                          <Select
                            size="sm"
                            aria-label={`${dayName(d)} ${p.start}`}
                            value={st.grid[key] ?? ""}
                            onChange={(v) => set({ grid: { ...st.grid, [key]: v } })}
                            options={subOptions}
                            className={s ? "border-transparent bg-transparent text-gray-900 shadow-none" : undefined}
                          />
                          {s && (s.teacher || s.room) && <div className="truncate px-3 pb-1.5 text-[11px] text-gray-700">{[s.teacher, s.room].filter(Boolean).join(" · ")}</div>}
                        </div>
                      </td>
                    );
                  })
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-text-tertiary">{t.saved}</p>
    </div>
  );
}
