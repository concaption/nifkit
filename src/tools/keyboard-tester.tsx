"use client";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Kbd } from "@/components/ui/Kbd";
import { cn } from "@/lib/utils";
import { Check, fmt, type ToolProps } from "./kit";
import { CopyIcon, KV, Table, td } from "./_developer/ui";

type Ev = { type: string; key: string; code: string; keyCode: number; location: number; ctrl: boolean; alt: boolean; shift: boolean; meta: boolean; repeat: boolean; time: number };

const ROWS: [string, string, number?][][] = [
  [["Escape", "Esc"], ["F1", "F1"], ["F2", "F2"], ["F3", "F3"], ["F4", "F4"], ["F5", "F5"], ["F6", "F6"], ["F7", "F7"], ["F8", "F8"], ["F9", "F9"], ["F10", "F10"], ["F11", "F11"], ["F12", "F12"]],
  [["Backquote", "`"], ["Digit1", "1"], ["Digit2", "2"], ["Digit3", "3"], ["Digit4", "4"], ["Digit5", "5"], ["Digit6", "6"], ["Digit7", "7"], ["Digit8", "8"], ["Digit9", "9"], ["Digit0", "0"], ["Minus", "-"], ["Equal", "="], ["Backspace", "⌫", 2]],
  [["Tab", "Tab", 1.5], ["KeyQ", "Q"], ["KeyW", "W"], ["KeyE", "E"], ["KeyR", "R"], ["KeyT", "T"], ["KeyY", "Y"], ["KeyU", "U"], ["KeyI", "I"], ["KeyO", "O"], ["KeyP", "P"], ["BracketLeft", "["], ["BracketRight", "]"], ["Backslash", "\\", 1.5]],
  [["CapsLock", "Caps", 1.75], ["KeyA", "A"], ["KeyS", "S"], ["KeyD", "D"], ["KeyF", "F"], ["KeyG", "G"], ["KeyH", "H"], ["KeyJ", "J"], ["KeyK", "K"], ["KeyL", "L"], ["Semicolon", ";"], ["Quote", "'"], ["Enter", "Enter", 2.25]],
  [["ShiftLeft", "Shift", 2.25], ["KeyZ", "Z"], ["KeyX", "X"], ["KeyC", "C"], ["KeyV", "V"], ["KeyB", "B"], ["KeyN", "N"], ["KeyM", "M"], ["Comma", ","], ["Period", "."], ["Slash", "/"], ["ShiftRight", "Shift", 2.75]],
  [["ControlLeft", "Ctrl", 1.25], ["MetaLeft", "Meta", 1.25], ["AltLeft", "Alt", 1.25], ["Space", "", 6.25], ["AltRight", "Alt", 1.25], ["MetaRight", "Meta", 1.25], ["ContextMenu", "Menu", 1.25], ["ControlRight", "Ctrl", 1.25]],
  [["ArrowLeft", "←"], ["ArrowUp", "↑"], ["ArrowDown", "↓"], ["ArrowRight", "→"], ["Insert", "Ins"], ["Delete", "Del"], ["Home", "Home"], ["End", "End"], ["PageUp", "PgUp"], ["PageDown", "PgDn"]],
];
const MOD_KEYS = ["Control", "Shift", "Alt", "Meta", "AltGraph", "CapsLock", "Fn", "OS"];

function combo(e: Ev, style: "plain" | "electron" | "vscode" | "mac") {
  const key = e.key === " " ? "Space" : e.key.length === 1 ? e.key.toUpperCase() : e.key;
  const isMod = MOD_KEYS.includes(e.key);
  if (style === "mac") return [e.ctrl && "⌃", e.alt && "⌥", e.shift && "⇧", e.meta && "⌘", !isMod && key].filter(Boolean).join("");
  const parts: string[] = [];
  if (style === "electron") {
    if (e.ctrl || e.meta) parts.push("CmdOrCtrl");
  } else {
    if (e.ctrl) parts.push(style === "vscode" ? "ctrl" : "Ctrl");
    if (e.meta) parts.push(style === "vscode" ? "cmd" : "Meta");
  }
  if (e.alt) parts.push(style === "vscode" ? "alt" : "Alt");
  if (e.shift) parts.push(style === "vscode" ? "shift" : "Shift");
  if (!isMod) parts.push(style === "vscode" ? key.toLowerCase() : key);
  return parts.join("+");
}

function jsCheck(e: Ev) {
  const conds = [`e.key === ${JSON.stringify(e.key)}`];
  if (e.ctrl) conds.push("e.ctrlKey");
  if (e.meta) conds.push("e.metaKey");
  if (e.alt) conds.push("e.altKey");
  if (e.shift) conds.push("e.shiftKey");
  return `if (${conds.join(" && ")}) { /* ... */ }`;
}

export default function KeyboardTester({ t, c }: ToolProps) {
  const [last, setLast] = useState<Ev | null>(null);
  const [log, setLog] = useState<Ev[]>([]);
  const [down, setDown] = useState<Set<string>>(new Set());
  const [seen, setSeen] = useState<Set<string>>(new Set());
  const [block, setBlock] = useState(true);
  const [active, setActive] = useState(false);
  const area = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      if (!active) return;
      if (block && ev.key !== "Tab") ev.preventDefault(); // Tab still moves focus so keyboard users can leave
      const e: Ev = { type: ev.type, key: ev.key, code: ev.code, keyCode: ev.keyCode, location: ev.location, ctrl: ev.ctrlKey, alt: ev.altKey, shift: ev.shiftKey, meta: ev.metaKey, repeat: ev.repeat, time: Math.round(ev.timeStamp) };
      if (ev.type === "keydown") {
        setLast(e);
        setDown((s) => new Set(s).add(ev.code));
        setSeen((s) => (s.has(ev.code) ? s : new Set(s).add(ev.code)));
      } else
        setDown((s) => {
          const n = new Set(s);
          n.delete(ev.code);
          return n;
        });
      setLog((l) => [e, ...l].slice(0, 40));
    };
    const blur = () => setDown(new Set());
    addEventListener("keydown", onKey);
    addEventListener("keyup", onKey);
    addEventListener("blur", blur);
    return () => {
      removeEventListener("keydown", onKey);
      removeEventListener("keyup", onKey);
      removeEventListener("blur", blur);
    };
  }, [active, block]);

  const loc = (l: number) => [t.locStandard, t.locLeft, t.locRight, t.locNumpad][l] ?? String(l);

  return (
    <div className="space-y-4">
      <div
        ref={area}
        tabIndex={0}
        role="application"
        aria-label={t.areaLabel}
        onFocus={() => setActive(true)}
        onBlur={() => {
          setActive(false);
          setDown(new Set());
        }}
        className={cn(
          "grid min-h-44 cursor-pointer place-items-center rounded-2xl border-2 border-dashed p-6 text-center transition-colors focus:outline-none",
          active ? "border-brand-primary bg-brand-primary-light/40" : "border-border-hover bg-surface-card",
        )}
      >
        {!active ? (
          <p className="text-sm text-text-secondary">{t.clickToStart}</p>
        ) : last ? (
          <div className="space-y-2">
            <div className="font-mono text-5xl font-semibold text-text-primary" dir="ltr">
              {last.key === " " ? "Space" : last.key}
            </div>
            <div className="text-sm text-text-secondary" dir="ltr">
              {combo(last, "plain")}
            </div>
          </div>
        ) : (
          <p className="text-sm text-text-secondary">{t.pressAny}</p>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-4">
        <Check label={t.block} v={block} set={setBlock} />
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="ms-auto"
          onClick={() => {
            setLog([]);
            setSeen(new Set());
            setLast(null);
          }}
        >
          {c.clear}
        </Button>
      </div>

      {last && (
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="panel">
            <KV
              rows={[
                ["event.key", JSON.stringify(last.key)],
                ["event.code", last.code || "-"],
                ["event.keyCode", String(last.keyCode)],
                ["event.location", `${last.location} (${loc(last.location)})`],
                [t.modifiers, ["ctrl", "alt", "shift", "meta"].filter((m) => last[m as "ctrl"]).join(" + ") || t.none],
                ["event.repeat", String(last.repeat)],
              ]}
            />
          </div>
          <div className="panel space-y-2">
            <h3 className="text-sm font-medium text-text-primary">{t.shortcutAs}</h3>
            {(
              [
                [t.fmtPlain, combo(last, "plain")],
                ["macOS", combo(last, "mac")],
                ["Electron", combo(last, "electron")],
                ["VS Code", combo(last, "vscode")],
                ["JavaScript", jsCheck(last)],
              ] as [string, string][]
            ).map(([k, v]) => (
              <div key={k} className="flex min-w-0 items-center gap-2">
                <span className="w-24 shrink-0 text-xs text-text-secondary">{k}</span>
                <code className="min-w-0 flex-1 truncate rounded-lg bg-surface-section px-2 py-1 font-mono text-[13px] text-text-primary" dir="ltr">
                  {v}
                </code>
                <CopyIcon text={v} c={c} />
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="panel overflow-x-auto">
        <div className="mb-2 flex justify-between text-xs text-text-tertiary">
          <span>{t.layoutNote}</span>
          <span>{fmt(t.tested, { n: seen.size })}</span>
        </div>
        <div className="min-w-[640px] space-y-1.5" dir="ltr">
          {ROWS.map((row, i) => (
            <div key={i} className={cn("flex gap-1.5", i === 0 && "mb-3", i === 6 && "mt-3")}>
              {row.map(([code, label, w = 1]) => (
                <div
                  key={code}
                  style={{ flex: `${w} 1 0` }}
                  className={cn(
                    "grid h-10 place-items-center rounded-lg border text-xs transition-colors",
                    down.has(code) ? "border-brand-primary bg-brand-primary text-brand-on-primary" : seen.has(code) ? "border-brand-primary/50 bg-brand-primary-light text-text-primary" : "border-border bg-surface-section text-text-secondary",
                  )}
                >
                  {label}
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>

      {log.length > 0 && (
        <Table head={[t.event, "key", "code", "keyCode", t.modifiers]}>
          {log.map((e, i) => (
            <tr key={i}>
              <td className={`${td} text-text-secondary`}>{e.type}</td>
              <td className={`${td} font-mono`} dir="ltr">
                {JSON.stringify(e.key)}
              </td>
              <td className={`${td} font-mono`} dir="ltr">
                {e.code}
              </td>
              <td className={`${td} font-mono`}>{e.keyCode}</td>
              <td className={td}>
                <span className="flex flex-wrap gap-1">
                  {e.ctrl && <Kbd>Ctrl</Kbd>}
                  {e.alt && <Kbd>Alt</Kbd>}
                  {e.shift && <Kbd>Shift</Kbd>}
                  {e.meta && <Kbd>Meta</Kbd>}
                </span>
              </td>
            </tr>
          ))}
        </Table>
      )}
      <p className="text-xs text-text-tertiary">{t.limits}</p>
    </div>
  );
}
