"use client";
// Advanced calculator workspace: mode tabs, worksheet + keypad, graphing, matrix, equations, statistics,
// programmer and units panels, history drawer, settings and shortcuts. Uses the editors' app shell.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  BarChart,
  Calculator,
  Cpu,
  Download,
  Grid3X3,
  Help,
  History,
  Keyboard,
  LineChart,
  Maximize2,
  Minimize2,
  Pencil,
  Plus,
  Scale,
  Settings,
  Trash2,
  Variable,
} from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Slider } from "@/components/ui/Slider";
import { cn } from "@/lib/utils";
import { download, fmt, Segmented, type ToolProps } from "../kit";
import { Dialog, EditorFrame, isTyping, matchKey, Notice, ShortcutsDialog, SidePanel, StatusBar, StatusButton, Toolbar, ToolSep } from "../_ed-code-editor/shell";
import { warmCas } from "./cas";
import { CalcCtx, useEvaluatedFor, type Calc } from "./ctx";
import { EquationsPanel } from "./EquationsPanel";
import type { ResultFormat } from "./format";
import { GraphPanel } from "./GraphPanel";
import { HistoryPanel } from "./HistoryPanel";
import { Keypad } from "./Keypad";
import { getMath, type Angle, type M, type NumMode } from "./math";
import { MatrixPanel } from "./MatrixPanel";
import { ProgrammerPanel } from "./ProgrammerPanel";
import { StatsPanel } from "./StatsPanel";
import { DEFAULT_SETTINGS, load, loadPart, MODES, newSheet, sampleLines, save, savePart, uid, type HistoryItem, type Mode, type Settings as S, type Sheet } from "./store";
import { UnitsPanel } from "./UnitsPanel";
import { resultText, Worksheet, type SheetApi } from "./Worksheet";
import type { EvalOut, Line } from "./worksheet";

const MODE_ICON = { scientific: Calculator, graphing: LineChart, matrix: Grid3X3, equations: Variable, statistics: BarChart, programmer: Cpu, units: Scale } as const;
const ANGLES: Angle[] = ["deg", "rad", "grad"];
const FORMATS: ResultFormat[] = ["decimal", "fraction", "sci", "eng"];
const NUMS: NumMode[] = ["float", "fraction", "big"];
const next = <T,>(list: T[], v: T) => list[(list.indexOf(v) + 1) % list.length];

export default function AdvancedCalculator({ t, c }: ToolProps) {
  const [ready, setReady] = useState(false);
  const [sheets, setSheets] = useState<Sheet[]>([]);
  const [activeId, setActiveId] = useState("");
  const [settings, setSettings] = useState<S>(DEFAULT_SETTINGS);
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [memory, setMemory] = useState(0);
  const [mode, setMode] = useState<Mode>("scientific");
  const [full, setFull] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [showKeypad, setShowKeypad] = useState(true);
  const [coarse, setCoarse] = useState(false);
  const [dialog, setDialog] = useState<null | "settings" | "help" | "rename" | "clear" | "delete">(null);
  const [renameText, setRenameText] = useState("");
  const [notice, setNotice] = useState<{ text: string; tone: "info" | "error" } | null>(null);
  const [m, setM] = useState<M | null>(null);
  const [mf, setMf] = useState<M | null>(null);
  const [loadErr, setLoadErr] = useState(false);
  const [intake, setIntake] = useState("");
  const [statsIntake, setStatsIntake] = useState<{ text: string; n: number } | undefined>();
  const api = useRef<SheetApi>(null);
  const noticeTimer = useRef(0);

  // Load saved state.
  useEffect(() => {
    const s = load();
    const list = s?.sheets?.length ? s.sheets : [newSheet(t.defaultSheetName, sampleLines())];
    setSheets(list);
    setActiveId(s?.activeSheet && list.some((x) => x.id === s.activeSheet) ? s.activeSheet : list[0].id);
    if (s?.settings) setSettings({ ...DEFAULT_SETTINGS, ...s.settings });
    if (Array.isArray(s?.history)) setHistory(s.history.slice(0, 200));
    if (typeof s?.memory === "number") setMemory(s.memory);
    if (s?.mode && MODES.includes(s.mode)) setMode(s.mode);
    setShowKeypad(loadPart("ui", { keypad: true }).keypad);
    setCoarse(matchMedia("(pointer: coarse)").matches);
    setReady(true);
  }, [t.defaultSheetName]);

  // Persist (debounced).
  useEffect(() => {
    if (!ready) return;
    const id = setTimeout(() => save({ v: 1, sheets, activeSheet: activeId, settings, history, memory, mode }), 400);
    return () => clearTimeout(id);
  }, [ready, sheets, activeId, settings, history, memory, mode]);
  useEffect(() => {
    if (ready) savePart("ui", { keypad: showKeypad });
  }, [ready, showKeypad]);

  // Engines for the current settings.
  useEffect(() => {
    let live = true;
    Promise.all([getMath(settings.num, settings.precision, settings.angle), getMath("float", 64, settings.angle)])
      .then(([a, b]) => {
        if (!live) return;
        setM(a);
        setMf(b);
        setLoadErr(false);
      })
      .catch(() => live && setLoadErr(true));
    return () => {
      live = false;
    };
  }, [settings.num, settings.precision, settings.angle]);
  useEffect(() => {
    // Start the symbolic engine download in the background once the page is idle.
    const id = window.setTimeout(warmCas, 1500);
    return () => clearTimeout(id);
  }, []);

  const notify = useCallback((text: string, tone: "info" | "error" = "info") => {
    setNotice({ text, tone });
    clearTimeout(noticeTimer.current);
    noticeTimer.current = window.setTimeout(() => setNotice(null), tone === "error" ? 6000 : 2500);
  }, []);

  const sheet = sheets.find((s) => s.id === activeId) ?? sheets[0];
  const setLines = useCallback((lines: Line[]) => setSheets((all) => all.map((s) => (s.id === activeId ? { ...s, lines, updated: Date.now() } : s))), [activeId]);

  const pushHistory = useCallback((expr: string, result: string, source: Mode) => {
    if (!expr.trim()) return;
    setHistory((h) => (h[0]?.expr === expr && h[0]?.result === result ? h : [{ id: uid(), expr, result, at: Date.now(), source }, ...h].slice(0, 200)));
  }, []);

  const sendToSheet = useCallback(
    (expr: string) => {
      setSheets((all) =>
        all.map((s) => {
          if (s.id !== activeId) return s;
          const lines = s.lines.slice();
          const lastEmpty = lines.length && !lines[lines.length - 1].src.trim();
          const nl = { id: uid(), src: expr };
          if (lastEmpty) lines.splice(lines.length - 1, 0, nl);
          else lines.push(nl, { id: uid(), src: "" });
          return { ...s, lines, updated: Date.now() };
        }),
      );
      setMode("scientific");
    },
    [activeId],
  );

  const ctx: Calc = useMemo(() => ({ t, c, settings, m, mf, pushHistory, sendToSheet, notify, memory, setMemory }), [t, c, settings, m, mf, pushHistory, sendToSheet, notify, memory]);

  // --- worksheet management
  const addSheet = () => {
    const s = newSheet(fmt(t.sheetN, { n: sheets.length + 1 }));
    setSheets((all) => [...all, s]);
    setActiveId(s.id);
    setMode("scientific");
  };
  const deleteSheet = () => {
    setSheets((all) => {
      const rest = all.filter((s) => s.id !== activeId);
      const list = rest.length ? rest : [newSheet(t.defaultSheetName)];
      setActiveId(list[0].id);
      return list;
    });
  };
  const exportSheet = (kind: "txt" | "md", out: EvalOut | null) => {
    if (!sheet) return;
    const rows = sheet.lines.map((l, i) => ({ src: l.src, res: resultText(out?.results[i]), kind: out?.results[i]?.kind }));
    let text: string;
    if (kind === "txt") {
      const w = Math.min(48, Math.max(8, ...rows.map((r) => r.src.length)));
      text = rows.map((r) => (r.res && r.kind !== "comment" ? `${r.src.padEnd(w)}  = ${r.res}` : r.src)).join("\n") + "\n";
    } else {
      const esc = (s: string) => s.replace(/\|/g, "\\|");
      text =
        `# ${sheet.name}\n\n| # | ${t.mdExpression} | ${t.mdResult} |\n|---|---|---|\n` +
        rows
          .filter((r) => r.src.trim())
          .map((r, i) => `| ${i + 1} | \`${esc(r.src)}\` | ${r.res ? (r.kind === "error" ? `*${esc(r.res)}*` : `\`${esc(r.res)}\``) : ""} |`)
          .join("\n") +
        "\n";
    }
    download(text, `${sheet.name.replace(/[\\/:*?"<>|]+/g, "-") || "worksheet"}.${kind}`, kind === "md" ? "text/markdown;charset=utf-8" : "text/plain;charset=utf-8");
  };

  // --- hand-over intake (the home page's paste-anything fills the first textarea)
  const onIntake = (text: string) => {
    setIntake(text);
    const trimmed = text.trim();
    if (!trimmed) return;
    const numbers = trimmed.split(/[\s,;|]+/).filter(Boolean);
    if (numbers.length >= 3 && numbers.every((x) => isFinite(Number(x)))) {
      setStatsIntake({ text: trimmed, n: Date.now() });
      setMode("statistics");
    } else {
      const lines = trimmed.split(/\r?\n/).slice(0, 200);
      setSheets((all) => {
        const s = newSheet(t.pastedSheetName, [...lines.map((src) => ({ id: uid(), src })), { id: uid(), src: "" }]);
        setActiveId(s.id);
        return [...all, s];
      });
      setMode("scientific");
    }
  };

  // --- keyboard
  const shortcuts = [
    { keys: "Enter", label: t.scEnter },
    { keys: "Up / Down", label: t.scUpDown },
    { keys: "Alt+Up / Alt+Down", label: t.scMoveLine },
    { keys: "Alt+Shift+Down", label: t.scDuplicate },
    { keys: "Mod+Shift+K", label: t.scDeleteLine },
    { keys: "Backspace", label: t.scBackspace },
    { keys: "Alt+1 ... Alt+7", label: t.scModes },
    { keys: "Alt+G", label: t.scAngle },
    { keys: "Alt+R", label: t.scFormat },
    { keys: "Alt+N", label: t.scNumber },
    { keys: "Alt+Y", label: t.scHistory },
    { keys: "Alt+K", label: t.scKeypad },
    { keys: "Mod+Shift+F", label: t.scFull },
    { keys: "Mod+/", label: t.scHelp },
    { keys: "+ / - / 0 / Arrows", label: t.scGraphKeys },
    { keys: "Esc", label: t.scEsc },
  ];
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (document.querySelector("[data-ed-modal]")) return;
      if (e.altKey && !e.ctrlKey && !e.metaKey && /^Digit[1-7]$/.test(e.code)) {
        e.preventDefault();
        setMode(MODES[Number(e.code.slice(5)) - 1]);
      } else if (matchKey(e, "Alt+G")) {
        e.preventDefault();
        setSettings((s) => ({ ...s, angle: next(ANGLES, s.angle) }));
      } else if (matchKey(e, "Alt+R")) {
        e.preventDefault();
        setSettings((s) => ({ ...s, fmt: next(FORMATS, s.fmt) }));
      } else if (matchKey(e, "Alt+N")) {
        e.preventDefault();
        setSettings((s) => ({ ...s, num: next(NUMS, s.num) }));
      } else if (matchKey(e, "Alt+Y")) {
        e.preventDefault();
        setShowHistory((v) => !v);
      } else if (matchKey(e, "Alt+K")) {
        e.preventDefault();
        setShowKeypad((v) => !v);
      } else if (matchKey(e, "Mod+Shift+F")) {
        e.preventDefault();
        setFull((v) => !v);
      } else if (matchKey(e, "Mod+/") || (e.key === "?" && !isTyping(e))) {
        e.preventDefault();
        setDialog("help");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // The worksheet is evaluated here so exports and the keypad see the same results.
  const out = useEvaluatedFor(ctx, sheet?.lines ?? []);

  if (!ready || !sheet)
    return (
      <div className="grid h-[min(80vh,900px)] min-h-[560px] place-items-center rounded-2xl border border-border bg-surface-card text-sm text-text-tertiary">
        <textarea className="sr-only" aria-hidden="true" tabIndex={-1} readOnly value="" />
        {t.loading}
      </div>
    );

  const angleLabel = { deg: "DEG", rad: "RAD", grad: "GRAD" }[settings.angle];
  return (
    <CalcCtx.Provider value={ctx}>
      <EditorFrame
        full={full}
        setFull={setFull}
        dropLabel={t.dropHint}
        onDropData={async (dt) => {
          const f = dt.files[0];
          if (!f) return;
          if (f.size > 2_000_000) return notify(t.fileTooBig, "error");
          const text = await f.text();
          const s = newSheet(f.name.replace(/\.[^.]+$/, ""), [...text.split(/\r?\n/).slice(0, 2000).map((src) => ({ id: uid(), src: src.replace(/\s{2,}= .*$/, "") })), { id: uid(), src: "" }]);
          setSheets((all) => [...all, s]);
          setActiveId(s.id);
          setMode("scientific");
        }}
      >
        {/* Receives text handed over from the home page's paste box. */}
        <textarea className="sr-only" tabIndex={-1} aria-hidden="true" aria-label={t.intakeLabel} value={intake} onChange={(e) => onIntake(e.target.value)} onFocus={(e) => e.currentTarget.blur()} />
        <Toolbar label={t.modesLabel}>
          <div role="tablist" aria-label={t.modesLabel} className="flex min-w-0 items-center gap-0.5">
            {MODES.map((md, i) => {
              const Icon = MODE_ICON[md];
              return (
                <button
                  key={md}
                  type="button"
                  role="tab"
                  aria-selected={mode === md}
                  title={`${t["mode_" + md]} (Alt+${i + 1})`}
                  onClick={() => setMode(md)}
                  className={cn(
                    "flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-[13px] font-medium transition-colors focus-visible:shadow-focus focus-visible:outline-none",
                    mode === md ? "bg-brand-primary-light text-brand-primary-ink" : "text-text-secondary hover:bg-surface-section hover:text-text-primary",
                  )}
                >
                  <Icon size={15} aria-hidden="true" />
                  <span>{t["mode_" + md]}</span>
                </button>
              );
            })}
          </div>
          <div className="ms-auto flex shrink-0 items-center gap-0.5 ps-2">
            <ToolSep />
            <IconButton label={t.history} size="sm" active={showHistory} onClick={() => setShowHistory((v) => !v)}>
              <History size={16} aria-hidden="true" />
            </IconButton>
            <IconButton label={t.settings} size="sm" onClick={() => setDialog("settings")}>
              <Settings size={16} aria-hidden="true" />
            </IconButton>
            <IconButton label={t.shortcuts} size="sm" onClick={() => setDialog("help")}>
              <Help size={16} aria-hidden="true" />
            </IconButton>
            <IconButton label={full ? t.exitFull : t.enterFull} size="sm" onClick={() => setFull(!full)}>
              {full ? <Minimize2 size={16} aria-hidden="true" /> : <Maximize2 size={16} aria-hidden="true" />}
            </IconButton>
          </div>
        </Toolbar>
        {notice && <Notice text={notice.text} tone={notice.tone} onClose={() => setNotice(null)} closeLabel={t.close} />}
        {loadErr && <Notice text={t.loadFailed} tone="error" onClose={() => setLoadErr(false)} closeLabel={t.close} />}
        <div className="relative flex min-h-0 flex-1">
          <main className="flex min-h-0 min-w-0 flex-1 flex-col" role="tabpanel" aria-label={t["mode_" + mode]}>
            {mode === "scientific" && (
              <>
                <div className="flex min-h-10 shrink-0 flex-wrap items-center gap-1 border-b border-border px-2 py-1">
                  <Select
                    size="sm"
                    label={t.worksheet}
                    value={sheet.id}
                    onChange={setActiveId}
                    options={sheets.map((s) => ({ value: s.id, label: s.name }))}
                    containerClassName="w-40 sm:w-52"
                  />
                  <IconButton label={t.newSheet} size="sm" onClick={addSheet}>
                    <Plus size={15} aria-hidden="true" />
                  </IconButton>
                  <IconButton
                    label={t.renameSheet}
                    size="sm"
                    onClick={() => {
                      setRenameText(sheet.name);
                      setDialog("rename");
                    }}
                  >
                    <Pencil size={15} aria-hidden="true" />
                  </IconButton>
                  <IconButton label={t.deleteSheet} size="sm" variant="danger" onClick={() => setDialog("delete")}>
                    <Trash2 size={15} aria-hidden="true" />
                  </IconButton>
                  <ToolSep />
                  <Button size="sm" variant="ghost" onClick={() => exportSheet("txt", out)}>
                    <Download size={14} aria-hidden="true" /> TXT
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => exportSheet("md", out)}>
                    <Download size={14} aria-hidden="true" /> MD
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => setDialog("clear")}>
                    {t.clearSheet}
                  </Button>
                  <div className="ms-auto">
                    <IconButton label={showKeypad ? t.hideKeypad : t.showKeypad} size="sm" active={showKeypad} onClick={() => setShowKeypad((v) => !v)}>
                      <Keyboard size={16} aria-hidden="true" />
                    </IconButton>
                  </div>
                </div>
                <div className="min-h-0 flex-1 overflow-y-auto">
                  {!m ? (
                    <p className="p-4 text-sm text-text-tertiary">{t.loadingEngine}</p>
                  ) : (
                    <Worksheet ref={api} lines={sheet.lines} out={out} osKeyboard={!(coarse && showKeypad)} onChange={setLines} onCommit={(e, r) => pushHistory(e, r, "scientific")} />
                  )}
                  <p className="px-3 py-3 text-[11.5px] text-text-tertiary">{t.sheetHint}</p>
                </div>
                {showKeypad && <Keypad api={api} />}
              </>
            )}
            {mode === "graphing" && <GraphPanel />}
            {mode === "matrix" && <MatrixPanel />}
            {mode === "equations" && <EquationsPanel />}
            {mode === "statistics" && <StatsPanel intake={statsIntake} />}
            {mode === "programmer" && <ProgrammerPanel />}
            {mode === "units" && <UnitsPanel />}
          </main>
          <SidePanel side="end" open={showHistory} label={t.history} width="w-72" onClose={() => setShowHistory(false)}>
            <HistoryPanel items={history} onClear={() => setHistory([])} onRemove={(id) => setHistory((h) => h.filter((x) => x.id !== id))} onClose={() => setShowHistory(false)} />
          </SidePanel>
        </div>
        <StatusBar>
          <StatusButton title={t.angleTitle} onClick={() => setSettings((s) => ({ ...s, angle: next(ANGLES, s.angle) }))}>
            <span className="font-semibold text-text-primary">{angleLabel}</span>
          </StatusButton>
          <StatusButton title={t.numberTitle} onClick={() => setSettings((s) => ({ ...s, num: next(NUMS, s.num) }))}>
            {t["num_" + settings.num]}
            {settings.num === "big" ? ` (${settings.precision})` : ""}
          </StatusButton>
          <StatusButton title={t.formatTitle} onClick={() => setSettings((s) => ({ ...s, fmt: next(FORMATS, s.fmt) }))}>
            {t["fmt_" + settings.fmt]}
          </StatusButton>
          <StatusButton title={t.settings} onClick={() => setDialog("settings")}>
            {fmt(t.digitsShort, { n: settings.digits })}
          </StatusButton>
          {memory !== 0 && <span dir="ltr">M = {memory}</span>}
          <span className="ms-auto hidden sm:inline">{t.localOnly}</span>
        </StatusBar>
      </EditorFrame>

      <Dialog
        open={dialog === "settings"}
        title={t.settings}
        onClose={() => setDialog(null)}
        closeLabel={t.close}
        footer={
          <Button variant="primary" onClick={() => setDialog(null)}>
            {t.done}
          </Button>
        }
      >
        <div className="space-y-4">
          <Segmented value={settings.angle} onChange={(angle) => setSettings((s) => ({ ...s, angle }))} label={t.angleTitle} showLabel options={ANGLES.map((a) => ({ value: a, label: a.toUpperCase() }))} />
          <Select label={t.numberTitle} value={settings.num} onChange={(v) => setSettings((s) => ({ ...s, num: v as NumMode }))} options={NUMS.map((n) => ({ value: n, label: t["numLong_" + n] }))} />
          {settings.num === "big" && (
            <NumberField label={t.precisionLabel} hint={t.precisionHint} value={settings.precision} onChange={(v) => setSettings((s) => ({ ...s, precision: Math.max(16, Math.min(1000, v ?? 64)) }))} min={16} max={1000} step={8} />
          )}
          <Segmented value={settings.fmt} onChange={(f) => setSettings((s) => ({ ...s, fmt: f }))} label={t.formatTitle} showLabel options={FORMATS.map((f) => ({ value: f, label: t["fmt_" + f] }))} />
          <Slider label={t.digitsLabel} value={settings.digits} min={1} max={64} step={1} onChange={(digits) => setSettings((s) => ({ ...s, digits }))} showValue thumbLabel={t.digitsLabel} />
          {settings.num !== "big" && settings.digits > 17 && <p className="text-[12px] text-text-tertiary">{t.digitsFloatNote}</p>}
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setSettings(DEFAULT_SETTINGS)}
          >
            {t.resetSettings}
          </Button>
        </div>
      </Dialog>

      <ShortcutsDialog open={dialog === "help"} onClose={() => setDialog(null)} title={t.shortcuts} closeLabel={t.close} list={shortcuts} />

      <Dialog
        open={dialog === "rename"}
        title={t.renameSheet}
        onClose={() => setDialog(null)}
        closeLabel={t.close}
        footer={
          <>
            <Button variant="ghost" onClick={() => setDialog(null)}>
              {t.cancel}
            </Button>
            <Button
              variant="primary"
              data-primary=""
              onClick={() => {
                const name = renameText.trim() || sheet.name;
                setSheets((all) => all.map((s) => (s.id === activeId ? { ...s, name } : s)));
                setDialog(null);
              }}
            >
              {t.save}
            </Button>
          </>
        }
      >
        <input
          value={renameText}
          onChange={(e) => setRenameText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              setSheets((all) => all.map((s) => (s.id === activeId ? { ...s, name: renameText.trim() || s.name } : s)));
              setDialog(null);
            }
          }}
          aria-label={t.sheetName}
          className="field h-10 w-full"
          maxLength={60}
          dir="auto"
        />
      </Dialog>

      <Dialog
        open={dialog === "clear" || dialog === "delete"}
        title={dialog === "clear" ? t.clearSheet : t.deleteSheet}
        onClose={() => setDialog(null)}
        closeLabel={t.close}
        footer={
          <>
            <Button variant="ghost" onClick={() => setDialog(null)}>
              {t.cancel}
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                if (dialog === "clear") setLines([{ id: uid(), src: "" }]);
                else deleteSheet();
                setDialog(null);
              }}
            >
              {dialog === "clear" ? t.clearSheet : t.deleteSheet}
            </Button>
          </>
        }
      >
        <p className="text-sm text-text-secondary">{fmt(dialog === "clear" ? t.confirmClear : t.confirmDelete, { name: sheet.name })}</p>
      </Dialog>
    </CalcCtx.Provider>
  );
}
