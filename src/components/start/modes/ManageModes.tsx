"use client";
// Manage modes: switch, duplicate, rename, delete (custom), reset (built-in), reorder, and the schedule.
import { useMemo, useState } from "react";
import { ChevronDown, ChevronUp, Copy, Pencil, Plus, RotateCcw, Trash2, X } from "@/components/icons";
import Modal from "@/components/Modal";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Select } from "@/components/ui/Select";
import { Switch } from "@/components/ui/Switch";
import { TimePicker } from "@/components/ui/DatePicker";
import { cloneMode, deleteMode, moveMode, renameMode, resetMode, setActive, setSchedule, type ModesState, type Rule } from "@/lib/focus/modes";
import { newId } from "@/lib/focus/sounds";
import { cn } from "@/lib/utils";
import type { Ui } from "../widgets/common";
import { modeIcon, modeName } from "./ModeSwitcher";

export default function ManageModes({ open, onClose, ui, state, locale }: { open: boolean; onClose: () => void; ui: Ui; state: ModesState; locale: string }) {
  const [renaming, setRenaming] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  // Weekday names starting Monday (Jan 5 2026 is a Monday).
  const days = useMemo(() => {
    const f = new Intl.DateTimeFormat(locale, { weekday: "short" });
    return [1, 2, 3, 4, 5, 6, 0].map((d) => ({ d, label: f.format(new Date(2026, 0, 4 + (d || 7))) }));
  }, [locale]);
  const rules = state.schedule.rules;
  const setRules = (r: Rule[]) => setSchedule({ rules: r });
  const saveName = (id: string) => {
    if (draft.trim()) renameMode(id, draft.trim());
    setRenaming(null);
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={ui.startModeManage}
      closeLabel={ui.startClose}
      side
      footer={
        <Button variant="primary" size="sm" onClick={onClose}>
          {ui.startDone}
        </Button>
      }
    >
      <div className="divide-y divide-border">
        <div className="py-3.5">
          <h3 className="mb-2 text-[13.5px] font-semibold text-text-primary">{ui.startModes}</h3>
          <ul className="space-y-1">
            {state.modes.map((m, i) => {
              const I = modeIcon(m);
              const on = m.id === state.active;
              const name = modeName(m, ui);
              return (
                <li key={m.id} className={cn("rounded-xl px-1.5 py-1", on && "bg-surface-section")}>
                  {renaming === m.id ? (
                    <form
                      className="flex items-center gap-2"
                      onSubmit={(e) => {
                        e.preventDefault();
                        saveName(m.id);
                      }}
                    >
                      <input autoFocus value={draft} onChange={(e) => setDraft(e.target.value)} aria-label={ui.startModeName} maxLength={40} dir="auto" className="field h-8 min-w-0 flex-1 text-[13px]" />
                      <Button type="submit" size="sm" variant="primary">
                        {ui.bmSave}
                      </Button>
                      <IconButton label={ui.cancel} size="sm" onClick={() => setRenaming(null)}>
                        <X aria-hidden="true" />
                      </IconButton>
                    </form>
                  ) : (
                    <div className="flex items-center gap-1">
                      <button type="button" onClick={() => setActive(m.id)} aria-pressed={on} className="flex min-w-0 flex-1 items-center gap-2 rounded-lg px-1 py-1 text-start focus-visible:shadow-focus focus-visible:outline-none">
                        <I size={16} aria-hidden="true" className={on ? "text-brand-primary" : "text-text-tertiary"} />
                        <span className="min-w-0 flex-1 truncate text-[13.5px] text-text-primary" dir="auto">
                          {name}
                        </span>
                        <span className="shrink-0 text-[11.5px] text-text-tertiary">{m.builtin ? ui.startModeBuiltin : ui.startModeCustom}</span>
                      </button>
                      <IconButton label={`${ui.startModeClone}: ${name}`} size="sm" onClick={() => cloneMode(m.id, ui.startModeCopyName.replace("{name}", name))}>
                        <Copy aria-hidden="true" />
                      </IconButton>
                      {m.builtin ? (
                        <IconButton label={`${ui.startModeReset}: ${name}`} size="sm" onClick={() => resetMode(m.id)}>
                          <RotateCcw aria-hidden="true" />
                        </IconButton>
                      ) : (
                        <>
                          <IconButton label={`${ui.startModeRename}: ${name}`} size="sm" onClick={() => (setDraft(name), setRenaming(m.id))}>
                            <Pencil aria-hidden="true" />
                          </IconButton>
                          <IconButton label={`${ui.startModeDelete}: ${name}`} size="sm" variant="danger" onClick={() => confirm(ui.startModeDeleteConfirm.replace("{name}", name)) && deleteMode(m.id)}>
                            <Trash2 aria-hidden="true" />
                          </IconButton>
                        </>
                      )}
                      <IconButton label={`${ui.startMoveUp}: ${name}`} size="sm" disabled={i === 0} onClick={() => moveMode(m.id, -1)} className="hidden sm:inline-flex">
                        <ChevronUp aria-hidden="true" />
                      </IconButton>
                      <IconButton label={`${ui.startMoveDown}: ${name}`} size="sm" disabled={i === state.modes.length - 1} onClick={() => moveMode(m.id, 1)} className="hidden sm:inline-flex">
                        <ChevronDown aria-hidden="true" />
                      </IconButton>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
          <p className="mt-2 text-[12.5px] leading-5 text-text-secondary">{ui.startModesHelp}</p>
        </div>

        <div className="py-3.5">
          <div className="mb-2 flex items-start justify-between gap-3">
            <div>
              <h3 className="text-[13.5px] font-semibold text-text-primary">{ui.startSchedule}</h3>
              <p className="mt-0.5 text-[12.5px] leading-5 text-text-secondary">{ui.startScheduleDesc}</p>
            </div>
            <Switch checked={state.schedule.on} onChange={(on) => setSchedule({ on, ...(on && !rules.length ? { rules: [{ id: newId(), mode: state.active, at: "09:00", days: [1, 2, 3, 4, 5] }] } : {}) })} aria-label={ui.startScheduleOn} />
          </div>
          {state.schedule.on && (
            <div className="space-y-2">
              {rules.map((r) => (
                <div key={r.id} className="space-y-2 rounded-xl border border-border p-2.5">
                  <div className="flex items-end gap-2">
                    <TimePicker value={r.at} onChange={(v) => v && setRules(rules.map((x) => (x.id === r.id ? { ...x, at: v } : x)))} label={ui.startRuleAt} size="sm" className="w-28" />
                    <Select
                      size="sm"
                      label={ui.startRuleMode}
                      value={r.mode}
                      containerClassName="min-w-0 flex-1"
                      onChange={(v) => setRules(rules.map((x) => (x.id === r.id ? { ...x, mode: v } : x)))}
                      options={state.modes.map((m) => ({ value: m.id, label: modeName(m, ui) }))}
                    />
                    <IconButton label={ui.startRuleDelete} size="sm" variant="danger" onClick={() => setRules(rules.filter((x) => x.id !== r.id))}>
                      <Trash2 aria-hidden="true" />
                    </IconButton>
                  </div>
                  <div className="flex flex-wrap gap-1" role="group" aria-label={ui.startRuleDays}>
                    {days.map(({ d, label }) => {
                      const on = r.days.includes(d);
                      return (
                        <button
                          key={d}
                          type="button"
                          aria-pressed={on}
                          onClick={() => setRules(rules.map((x) => (x.id === r.id ? { ...x, days: on ? x.days.filter((y) => y !== d) : [...x.days, d] } : x)))}
                          className={cn(
                            "h-7 min-w-9 rounded-lg border px-1.5 text-[12px] font-medium transition-colors focus-visible:shadow-focus focus-visible:outline-none",
                            on ? "border-brand-primary bg-brand-primary-light text-text-primary" : "border-border text-text-tertiary hover:text-text-primary",
                          )}
                        >
                          {label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
              <Button size="sm" variant="secondary" className="gap-1.5" onClick={() => setRules([...rules, { id: newId(), mode: state.active, at: "18:00", days: [0, 1, 2, 3, 4, 5, 6] }])}>
                <Plus size={14} aria-hidden="true" />
                {ui.startRuleAdd}
              </Button>
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}
