"use client";
// Subtitle editor: cue list + properties, media preview with live overlay, waveform timeline with draggable cues,
// timing tools (shift, two-point stretch, frame-rate), find & replace, fixes, and export to SRT/VTT/ASS/SBV/TXT.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Captions,
  Close,
  CornerDownLeft,
  CornerDownRight,
  Download,
  FilePlus,
  FolderOpen,
  Keyboard,
  Maximize2,
  Merge,
  Minimize2,
  PanelLeft,
  PanelRight,
  Pause,
  Play,
  Plus,
  Redo2,
  Search,
  Split,
  Timer,
  Trash2,
  Undo2,
  Video,
  Wand2,
  ZoomIn,
  ZoomOut,
} from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Slider } from "@/components/ui/Slider";
import { Spinner } from "@/components/ui/Spinner";
import { Switch } from "@/components/ui/Switch";
import { Textarea } from "@/components/ui/Textarea";
import { cn } from "@/lib/utils";
import { Check, FileDrop, baseName, copyText, download, fmt, type ToolProps, useRecordFiles } from "../kit";
import {
  Dialog,
  EditorFrame,
  MenuBar,
  Notice,
  PanelTitle,
  RecoveryBanner,
  ShortcutsDialog,
  SidePanel,
  StatusBar,
  StatusButton,
  ToolSep,
  Toolbar,
  isTyping,
  matchKey,
  useDarkTheme,
  useHistory,
  useRecovery,
  useWide,
  type Menu,
} from "../_ed-code-editor/shell";
import { decodeBytes } from "../_ed-code-editor/text";
import { CueTable } from "./CueTable";
import { FixDialog, FpsDialog, ShiftDialog, StretchDialog, TimeInput, type Scope } from "./Dialogs";
import {
  FORMATS,
  convertFps,
  cps,
  fixIssues,
  formatTime,
  matchesCue,
  mergeCues,
  newId,
  overlapIds,
  parse,
  plainText,
  replaceInCues,
  shiftCues,
  sortCues,
  splitCue,
  stretchCues,
  visibleChars,
  write,
  type Cue,
  type Doc,
  type Fmt,
} from "./formats";
import { computePeaks, createClock, sampleSpeech, sampleSrt, useClock, type Peaks } from "./media";
import { Timeline } from "./Timeline";

type Meta = Omit<Doc, "cues"> & { name: string };
type Snapshot = { cues: Cue[]; meta: Meta; out: Fmt };
type Media = { url: string; name: string; kind: "video" | "audio"; size: number };

const SUB_EXT = /\.(srt|vtt|ass|ssa|sbv|txt|sub)$/i;
const MEDIA_EXT = /\.(mp4|m4v|webm|mkv|mov|ogv|mp3|wav|ogg|oga|m4a|aac|flac|opus|weba)$/i;
const MAX_WAVE = 400 * 1024 * 1024;
const PREFS = "toolkit:subtitle-editor:prefs";
const blankMeta = (): Meta => ({ format: "srt", name: "subtitles.srt" });

export default function SubtitleEditor({ t, c }: ToolProps) {
  const dark = useDarkTheme();
  const wide = useWide();
  const hist = useHistory<Cue[]>([]);
  const cues = hist.value;
  const [meta, setMeta] = useState<Meta>(blankMeta);
  const [out, setOut] = useState<Fmt>("srt");
  const [started, setStarted] = useState(false);
  const [savedRef, setSavedRef] = useState<Cue[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const anchor = useRef<string | null>(null);
  const [media, setMedia] = useState<Media | null>(null);
  const [peaks, setPeaks] = useState<Peaks | null>(null);
  const [wave, setWave] = useState<"idle" | "loading" | "error" | "skipped">("idle");
  const [mediaDur, setMediaDur] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [zoom, setZoom] = useState(80);
  const [follow, setFollow] = useState(true);
  const [mediaOpen, setMediaOpen] = useState(true);
  const [right, setRight] = useState(true);
  const [full, setFull] = useState(false);
  const [maxCps, setMaxCps] = useState(20);
  const [defaultDur, setDefaultDur] = useState(2000);
  const [findOpen, setFindOpen] = useState(false);
  const [find, setFind] = useState("");
  const [repl, setRepl] = useState("");
  const [regex, setRegex] = useState(false);
  const [caseSens, setCaseSens] = useState(false);
  const [dialog, setDialog] = useState<null | "shift" | "stretch" | "fps" | "fix" | "shortcuts" | "about">(null);
  const [notice, setNotice] = useState<{ text: string; tone?: "info" | "error" } | null>(null);
  const clock = useMemo(createClock, []);
  const videoRef = useRef<HTMLVideoElement>(null);
  const stopAt = useRef<number | null>(null);
  const subInput = useRef<HTMLInputElement>(null);
  const mediaInput = useRef<HTMLInputElement>(null);
  // The empty-state FileDrop restores; the editor keeps its own cues. The Open buttons only record.
  const record = useRecordFiles();
  const textRef = useRef<HTMLTextAreaElement>(null);
  const findRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!wide) {
      setRight(false);
    }
  }, [wide]);
  useEffect(() => {
    try {
      const p = JSON.parse(localStorage.getItem(PREFS) ?? "{}");
      if (typeof p.maxCps === "number") setMaxCps(p.maxCps);
      if (typeof p.defaultDur === "number") setDefaultDur(p.defaultDur);
      if (typeof p.follow === "boolean") setFollow(p.follow);
    } catch {}
  }, []);
  useEffect(() => {
    try {
      localStorage.setItem(PREFS, JSON.stringify({ maxCps, defaultDur, follow }));
    } catch {}
  }, [maxCps, defaultDur, follow]);

  // ------------------------------------------------------------ derived

  const sorted = useMemo(() => sortCues(cues), [cues]);
  const numbers = useMemo(() => new Map(sorted.map((c, i) => [c.id, i + 1])), [sorted]);
  const overlaps = useMemo(() => overlapIds(cues), [cues]);
  const fastCount = useMemo(() => cues.filter((c) => cps(c) > maxCps).length, [cues, maxCps]);
  const shown = useMemo(() => (findOpen && find ? sorted.filter((c) => matchesCue(c, find, { regex, caseSensitive: caseSens })) : sorted), [sorted, findOpen, find, regex, caseSens]);
  const one = selected.size === 1 ? (cues.find((c) => selected.has(c.id)) ?? null) : null;
  const dirty = cues !== savedRef;
  const lastEnd = sorted.length ? Math.max(...sorted.map((c) => c.end)) : 0;
  const duration = Math.max(mediaDur, lastEnd + 5000, 30000);
  const activeId = useClock(clock, (ms) => sorted.find((c) => ms >= c.start && ms < c.end)?.id ?? null);
  const regexError = useMemo(() => {
    if (!regex || !find) return "";
    try {
      new RegExp(find);
      return "";
    } catch (e) {
      return e instanceof Error ? e.message : String(e);
    }
  }, [find, regex]);

  // ------------------------------------------------------------ recovery

  const metaRef = useRef(meta);
  metaRef.current = meta;
  const outRef = useRef(out);
  outRef.current = out;
  const recovery = useRecovery<Snapshot>("subtitle-editor", () => (hist.value.length ? { cues: hist.value, meta: metaRef.current, out: outRef.current } : null));
  const touch = recovery.touch;
  useEffect(() => {
    if (started) touch();
  }, [cues, meta, out, started, touch]);

  const restore = (yes: boolean) => {
    const snap = recovery.answer(yes);
    if (!snap) return;
    if (dirty && cues.length && !confirm(t.confirmReplace)) return;
    hist.reset(snap.cues);
    setSavedRef([]);
    setMeta(snap.meta);
    setOut(snap.out);
    setSelected(new Set());
    setStarted(true);
  };

  // ------------------------------------------------------------ loading

  const loadSubtitles = useCallback(
    async (file: File) => {
      if (hist.value.length && hist.value !== savedRef && !confirm(t.confirmReplace)) return;
      const d = decodeBytes(new Uint8Array(await file.arrayBuffer()));
      const doc = parse(d.text, file.name);
      if (!doc.cues.length && doc.format !== "txt") {
        setNotice({ text: fmt(t.noCuesFound, { name: file.name }), tone: "error" });
        return;
      }
      const { cues: cs, ...rest } = doc;
      hist.reset(cs);
      setSavedRef(cs);
      setMeta({ ...rest, name: file.name });
      setOut(doc.format);
      setSelected(new Set());
      setStarted(true);
      setNotice(d.enc !== "utf-8" ? { text: fmt(t.readEncoding, { enc: d.enc }) } : null);
    },
    [hist, savedRef, t],
  );

  const loadMedia = useCallback(
    async (file: File) => {
      setMedia((old) => {
        if (old) URL.revokeObjectURL(old.url);
        return { url: URL.createObjectURL(file), name: file.name, kind: file.type.startsWith("audio") || /\.(mp3|wav|ogg|oga|m4a|aac|flac|opus|weba)$/i.test(file.name) ? "audio" : "video", size: file.size };
      });
      setPeaks(null);
      setMediaDur(0);
      setMediaOpen(true);
      setStarted(true);
      clock.set(0);
      if (file.size > MAX_WAVE) {
        setWave("skipped");
        return;
      }
      setWave("loading");
      const token = (waveToken.current = {});
      try {
        const p = await computePeaks(file, 100, () => waveToken.current !== token);
        if (waveToken.current !== token) return;
        setPeaks(p);
        setWave("idle");
        if (p) setMediaDur((d) => Math.max(d, p.duration));
      } catch {
        if (waveToken.current === token) setWave("error");
      }
    },
    [clock],
  );
  const waveToken = useRef<object>({});
  useEffect(() => () => void (media && URL.revokeObjectURL(media.url)), [media]);

  const takeFiles = useCallback(
    async (files: File[]) => {
      const sub = files.find((f) => SUB_EXT.test(f.name) || /text|subrip|vtt/.test(f.type));
      const med = files.find((f) => f !== sub && (f.type.startsWith("video") || f.type.startsWith("audio") || MEDIA_EXT.test(f.name)));
      if (sub) await loadSubtitles(sub);
      if (med) await loadMedia(med);
      if (!sub && !med && files.length) setNotice({ text: t.unsupportedFile, tone: "error" });
    },
    [loadSubtitles, loadMedia, t],
  );

  const sample = useCallback(() => [new File([sampleSrt()], "sample.srt", { type: "application/x-subrip" }), new File([sampleSpeech()], "sample-voice.wav", { type: "audio/wav" })], []);

  const newBlank = () => {
    if (dirty && cues.length && !confirm(t.confirmReplace)) return;
    hist.reset([]);
    setSavedRef([]);
    setMeta(blankMeta());
    setOut("srt");
    setSelected(new Set());
    setStarted(true);
  };

  // ------------------------------------------------------------ playback

  const seek = useCallback(
    (ms: number) => {
      ms = Math.max(0, ms);
      const v = videoRef.current;
      if (v && media) v.currentTime = ms / 1000;
      clock.set(ms);
    },
    [clock, media],
  );

  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    const tick = () => {
      const v = videoRef.current;
      if (v) {
        const ms = v.currentTime * 1000;
        if (stopAt.current !== null && ms >= stopAt.current) {
          v.pause();
          stopAt.current = null;
        }
        clock.set(ms);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, clock]);

  const togglePlay = useCallback(() => {
    const v = videoRef.current;
    if (!v || !media) return;
    stopAt.current = null;
    if (v.paused) void v.play();
    else v.pause();
  }, [media]);

  const playCue = (cue: Cue) => {
    const v = videoRef.current;
    if (!v || !media) return seek(cue.start);
    seek(cue.start);
    stopAt.current = cue.end;
    void v.play();
  };

  // ------------------------------------------------------------ editing

  const apply = useCallback((next: Cue[], merge?: string) => hist.apply(next, merge), [hist]);
  const update = useCallback((id: string, p: Partial<Cue>, merge?: string) => apply(hist.value.map((x) => (x.id === id ? { ...x, ...p } : x)), merge), [apply, hist]);

  const select = useCallback(
    (id: string, mode: "single" | "toggle" | "range") => {
      setSelected((s) => {
        if (mode === "toggle") {
          const n = new Set(s);
          if (n.has(id)) n.delete(id);
          else n.add(id);
          anchor.current = id;
          return n;
        }
        if (mode === "range" && anchor.current) {
          const list = sortCues(hist.value);
          const a = list.findIndex((x) => x.id === anchor.current);
          const b = list.findIndex((x) => x.id === id);
          if (a >= 0 && b >= 0) return new Set(list.slice(Math.min(a, b), Math.max(a, b) + 1).map((x) => x.id));
        }
        anchor.current = id;
        return s.size === 1 && s.has(id) ? s : new Set([id]);
      });
    },
    [hist],
  );
  const selectOnly = (id: string) => {
    anchor.current = id;
    setSelected(new Set([id]));
  };

  const addCue = useCallback(
    (at?: number) => {
      const list = sortCues(hist.value);
      let start = at ?? clock.get();
      const sel = list.filter((x) => selected.has(x.id)).pop();
      if (at === undefined && (!media || list.some((x) => start >= x.start && start < x.end))) start = sel ? sel.end + 100 : list.length ? list[list.length - 1].end + 100 : clock.get();
      start = Math.max(0, Math.round(start));
      const next = list.find((x) => x.start > start);
      const end = next ? Math.max(start + 500, Math.min(start + defaultDur, next.start - 50)) : start + defaultDur;
      const cue: Cue = { id: newId(), start, end, text: "", ...(meta.format === "ass" ? { style: "Default", layer: 0 } : {}) };
      apply([...hist.value, cue]);
      selectOnly(cue.id);
      setRight(true);
      requestAnimationFrame(() => textRef.current?.focus());
    },
    [hist, clock, selected, media, defaultDur, meta.format, apply],
  );

  const deleteSelected = useCallback(() => {
    if (!selected.size) return;
    const list = sortCues(hist.value);
    const idx = list.findIndex((x) => selected.has(x.id));
    const rest = list.filter((x) => !selected.has(x.id));
    apply(hist.value.filter((x) => !selected.has(x.id)));
    const next = rest[Math.min(idx, rest.length - 1)];
    setSelected(next ? new Set([next.id]) : new Set());
  }, [selected, hist, apply]);

  const splitSelected = useCallback(() => {
    const cue = hist.value.find((x) => selected.has(x.id));
    if (!cue) return;
    const parts = splitCue(cue, clock.get());
    if (!parts) return;
    apply(hist.value.flatMap((x) => (x.id === cue.id ? parts : [x])));
    setSelected(new Set([parts[1].id]));
  }, [hist, selected, clock, apply]);

  const mergeSelected = useCallback(() => {
    const list = hist.value.filter((x) => selected.has(x.id));
    if (list.length < 2) return;
    const m = mergeCues(list);
    apply([...hist.value.filter((x) => !selected.has(x.id)), m]);
    setSelected(new Set([m.id]));
  }, [hist, selected, apply]);

  /** Target for "set start/end": the selected cue, else the cue under the playhead. */
  const target = () => (selected.size === 1 ? hist.value.find((x) => selected.has(x.id)) : sortCues(hist.value).find((x) => clock.get() >= x.start && clock.get() < x.end));

  const setStartHere = useCallback(() => {
    const cue = target();
    if (!cue) return setNotice({ text: t.selectACue });
    const s = Math.round(clock.get());
    update(cue.id, { start: s, end: cue.end <= s ? s + defaultDur : cue.end });
    selectOnly(cue.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hist, selected, clock, update, defaultDur, t]);

  const setEndHere = useCallback(() => {
    const cue = target();
    if (!cue) return setNotice({ text: t.selectACue });
    const e = Math.round(clock.get());
    if (e <= cue.start) return setNotice({ text: t.endBeforeStart, tone: "error" });
    update(cue.id, { end: e });
    // Move on to the next cue, so timing a whole file is [ ] [ ] [ ] while it plays.
    const list = sortCues(hist.value);
    const next = list[list.findIndex((x) => x.id === cue.id) + 1];
    if (next) selectOnly(next.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hist, selected, clock, update, t]);

  const scopeIds = (scope: Scope) => {
    if (scope === "all") return undefined;
    if (scope === "selected") return new Set(selected);
    const first = Math.min(...hist.value.filter((x) => selected.has(x.id)).map((x) => x.start));
    return new Set(hist.value.filter((x) => x.start >= first).map((x) => x.id));
  };

  const onCueTime = useCallback(
    (id: string, s: number, e: number, final: boolean) => {
      if (final) return hist.commit();
      hist.preview(hist.value.map((x) => (x.id === id ? { ...x, start: s, end: e } : x)));
    },
    [hist],
  );

  const replaceAll = () => {
    if (regexError) return;
    try {
      const r = replaceInCues(hist.value, find, repl, { regex, caseSensitive: caseSens }, selected.size > 1 ? new Set(selected) : undefined);
      if (r.count) apply(r.cues);
      setNotice({ text: fmt(t.replacedN, { n: r.count }) });
    } catch (e) {
      setNotice({ text: String(e), tone: "error" });
    }
  };

  // ------------------------------------------------------------ export

  const fileName = (f: Fmt) => `${baseName(meta.name) || "subtitles"}.${FORMATS.find((x) => x.id === f)!.ext}`;
  const exportAs = useCallback(
    (f: Fmt) => {
      const { name: _n, ...rest } = meta;
      void _n;
      const text = write({ ...rest, cues: hist.value }, f);
      download(text, fileName(f), `${FORMATS.find((x) => x.id === f)!.mime};charset=utf-8`);
      setSavedRef(hist.value);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [meta, hist],
  );
  const copyAs = async (f: Fmt) => {
    const { name: _n, ...rest } = meta;
    void _n;
    await copyText(write({ ...rest, cues: hist.value }, f));
    setNotice({ text: t.copiedSubs });
  };

  // ------------------------------------------------------------ keyboard

  const zoomBy = (k: number) => setZoom((z) => Math.max(5, Math.min(1000, z * k)));
  const onKeyDownCapture = (e: React.KeyboardEvent) => {
    if (document.querySelector("[data-ed-modal]")) return;
    const typing = isTyping(e);
    const go = (fn: () => void) => {
      e.preventDefault();
      e.stopPropagation();
      fn();
    };
    if (matchKey(e, "Mod+z")) return go(hist.undo);
    if (matchKey(e, "Mod+Shift+z") || matchKey(e, "Mod+y")) return go(hist.redo);
    if (matchKey(e, "Mod+s")) return go(() => exportAs(out));
    if (matchKey(e, "Mod+o")) return go(() => subInput.current?.click());
    if (matchKey(e, "Mod+f") || matchKey(e, "Mod+h")) return go(() => (setFindOpen(true), requestAnimationFrame(() => findRef.current?.focus())));
    if (matchKey(e, "F1")) return go(() => setDialog("shortcuts"));
    if (matchKey(e, "Alt+p")) return go(togglePlay);
    if (matchKey(e, "Alt+[")) return go(setStartHere);
    if (matchKey(e, "Alt+]")) return go(setEndHere);
    if (matchKey(e, "Alt+n")) return go(() => addCue());
    if (typing) return;
    // Menus, sliders and lists handle their own keys.
    if ((e.target as HTMLElement).closest?.("[role=menu],[role=menubar],[role=slider],[role=listbox],[role=dialog]")) return;
    if (e.key === " " && !(e.target as HTMLElement).closest("button")) return go(togglePlay);
    if (matchKey(e, "[")) return go(setStartHere);
    if (matchKey(e, "]")) return go(setEndHere);
    if (e.key === "Delete" || e.key === "Backspace") return go(deleteSelected);
    if (matchKey(e, "s")) return go(splitSelected);
    if (matchKey(e, "m")) return go(mergeSelected);
    if (matchKey(e, "Insert")) return go(() => addCue());
    if (matchKey(e, "Mod+a")) return go(() => setSelected(new Set(hist.value.map((x) => x.id))));
    if (e.key === "+" || e.key === "=") return go(() => zoomBy(1.25));
    if (e.key === "-") return go(() => zoomBy(0.8));
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") return go(() => seek(clock.get() + (e.key === "ArrowLeft" ? -1 : 1) * (e.shiftKey ? 100 : 1000)));
    if (e.key === "ArrowUp" || e.key === "ArrowDown") {
      return go(() => {
        const list = shown;
        if (!list.length) return;
        const i = list.findIndex((x) => selected.has(x.id));
        const j = i < 0 ? 0 : Math.max(0, Math.min(list.length - 1, i + (e.key === "ArrowUp" ? -1 : 1)));
        selectOnly(list[j].id);
        if (!playing) seek(list[j].start);
      });
    }
    if (e.key === "Enter" && one) return go(() => (setRight(true), requestAnimationFrame(() => textRef.current?.focus())));
    if (e.key === "Escape" && selected.size) return go(() => setSelected(new Set()));
  };

  // ------------------------------------------------------------ menus

  const hasCues = cues.length > 0;
  const hasSel = selected.size > 0;
  const menus: Menu[] = [
    {
      label: t.menuFile,
      items: [
        { label: t.newBlank, onSelect: newBlank },
        { label: t.openSubs, shortcut: "Mod+O", onSelect: () => subInput.current?.click() },
        { label: t.loadMedia, onSelect: () => mediaInput.current?.click() },
        { label: t.unloadMedia, onSelect: () => (setMedia(null), setPeaks(null), setMediaDur(0), setWave("idle")), disabled: !media },
        { sep: true },
        ...FORMATS.map((f) => ({ label: fmt(t.downloadAs, { fmt: f.label }), shortcut: f.id === out ? "Mod+S" : undefined, onSelect: () => exportAs(f.id), disabled: !hasCues })),
        { sep: true },
        { label: fmt(t.copyAs, { fmt: FORMATS.find((f) => f.id === out)!.label }), onSelect: () => void copyAs(out), disabled: !hasCues },
      ],
    },
    {
      label: t.menuEdit,
      items: [
        { label: t.undo, shortcut: "Mod+Z", onSelect: hist.undo, disabled: !hist.canUndo },
        { label: t.redo, shortcut: "Mod+Shift+Z", onSelect: hist.redo, disabled: !hist.canRedo },
        { sep: true },
        { label: t.addCue, shortcut: "Alt+N", onSelect: () => addCue() },
        { label: t.splitCue, shortcut: "S", onSelect: splitSelected, disabled: selected.size !== 1 },
        { label: t.mergeCues, shortcut: "M", onSelect: mergeSelected, disabled: selected.size < 2 },
        { label: t.deleteCues, shortcut: "Delete", onSelect: deleteSelected, disabled: !hasSel },
        { sep: true },
        { label: t.selectAll, shortcut: "Mod+A", onSelect: () => setSelected(new Set(cues.map((x) => x.id))), disabled: !hasCues },
        { label: t.findReplace, shortcut: "Mod+F", onSelect: () => (setFindOpen(true), requestAnimationFrame(() => findRef.current?.focus())) },
      ],
    },
    {
      label: t.menuTiming,
      items: [
        { label: t.setStart, shortcut: "[", onSelect: setStartHere, disabled: !hasCues },
        { label: t.setEnd, shortcut: "]", onSelect: setEndHere, disabled: !hasCues },
        { sep: true },
        { label: t.shiftTimes, onSelect: () => setDialog("shift"), disabled: !hasCues },
        { label: t.stretchTimes, onSelect: () => setDialog("stretch"), disabled: cues.length < 2 },
        { label: t.fpsConvert, onSelect: () => setDialog("fps"), disabled: !hasCues },
      ],
    },
    {
      label: t.menuTools,
      items: [
        { label: t.fixIssues, onSelect: () => setDialog("fix"), disabled: !hasCues },
        { label: t.renumber, onSelect: () => (apply(sortCues(hist.value)), setNotice({ text: t.renumbered })), disabled: !hasCues },
      ],
    },
    {
      label: t.menuView,
      items: [
        { label: t.mediaPanel, checked: mediaOpen, onSelect: () => setMediaOpen((x) => !x) },
        { label: t.properties, checked: right, onSelect: () => setRight((x) => !x) },
        { label: t.followPlayback, checked: follow, onSelect: () => setFollow((x) => !x) },
        { sep: true },
        { label: t.zoomIn, shortcut: "+", onSelect: () => zoomBy(1.25) },
        { label: t.zoomOut, shortcut: "-", onSelect: () => zoomBy(0.8) },
        { label: t.zoomFit, onSelect: () => setZoom(Math.max(5, Math.min(1000, (timelineW.current - 20) / (duration / 1000)))) },
        { sep: true },
        { label: full ? t.exitFullScreen : t.fullScreen, onSelect: () => setFull((f) => !f) },
      ],
    },
    {
      label: t.menuHelp,
      items: [
        { label: t.shortcuts, shortcut: "F1", onSelect: () => setDialog("shortcuts") },
        { label: t.aboutLimits, onSelect: () => setDialog("about") },
      ],
    },
  ];
  const timelineW = useRef(800);
  const timelineBox = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = timelineBox.current;
    if (!el) return;
    const ro = new ResizeObserver(() => (timelineW.current = el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, [started]);

  const shortcuts = [
    { keys: "Space / Alt+P", label: t.playPause },
    { keys: "[ / Alt+[", label: t.setStart },
    { keys: "] / Alt+]", label: t.setEnd },
    { keys: "Alt+N / Insert", label: t.addCue },
    { keys: "S", label: t.splitCue },
    { keys: "M", label: t.mergeCues },
    { keys: "Delete", label: t.deleteCues },
    { keys: "ArrowUp / ArrowDown", label: t.prevNextCue },
    { keys: "ArrowLeft / ArrowRight", label: t.seek1s },
    { keys: "Shift+ArrowLeft / Shift+ArrowRight", label: t.seek100 },
    { keys: "Enter", label: t.editText },
    { keys: "Mod+Z", label: t.undo },
    { keys: "Mod+Shift+Z / Mod+Y", label: t.redo },
    { keys: "Mod+F", label: t.findReplace },
    { keys: "Mod+S", label: t.downloadCurrent },
    { keys: "Mod+O", label: t.openSubs },
    { keys: "+ / -", label: t.zoomTimeline },
    { keys: "Mod+Wheel", label: t.zoomTimeline },
    { keys: "F1", label: t.shortcuts },
  ];

  // ------------------------------------------------------------ render

  const sel = sorted.filter((x) => selected.has(x.id));
  const stretchA = sel.length >= 2 ? sel[0].start : (sorted[0]?.start ?? 0);
  const stretchB = sel.length >= 2 ? sel[sel.length - 1].start : (sorted[sorted.length - 1]?.start ?? 0);

  return (
    <EditorFrame full={full} setFull={setFull} onDropData={(dt) => void takeFiles(Array.from(dt.files))} dropLabel={t.dropAnywhere} onKeyDownCapture={onKeyDownCapture}>
      <input ref={subInput} type="file" hidden accept=".srt,.vtt,.ass,.ssa,.sbv,.txt,.sub" onChange={(e) => (record(e.target.files)[0] && void loadSubtitles(e.target.files![0]), (e.target.value = ""))} />
      <input ref={mediaInput} type="file" hidden accept="video/*,audio/*,.mkv" onChange={(e) => (record(e.target.files)[0] && void loadMedia(e.target.files![0]), (e.target.value = ""))} />

      <MenuBar menus={menus} label={t.menuBar}>
        <IconButton size="sm" label={full ? t.exitFullScreen : t.fullScreen} onClick={() => setFull((f) => !f)}>
          {full ? <Minimize2 aria-hidden="true" /> : <Maximize2 aria-hidden="true" />}
        </IconButton>
      </MenuBar>

      <Toolbar label={t.toolbar}>
        <IconButton size="sm" label={t.mediaPanel} active={mediaOpen} onClick={() => setMediaOpen((x) => !x)}>
          <PanelLeft aria-hidden="true" />
        </IconButton>
        <ToolSep />
        <IconButton size="sm" label={t.openSubs} onClick={() => subInput.current?.click()}>
          <FolderOpen aria-hidden="true" />
        </IconButton>
        <IconButton size="sm" label={t.loadMedia} onClick={() => mediaInput.current?.click()}>
          <Video aria-hidden="true" />
        </IconButton>
        <IconButton size="sm" label={t.downloadCurrent} disabled={!hasCues} onClick={() => exportAs(out)}>
          <Download aria-hidden="true" />
        </IconButton>
        <ToolSep />
        <IconButton size="sm" label={t.undo} disabled={!hist.canUndo} onClick={hist.undo}>
          <Undo2 aria-hidden="true" />
        </IconButton>
        <IconButton size="sm" label={t.redo} disabled={!hist.canRedo} onClick={hist.redo}>
          <Redo2 aria-hidden="true" />
        </IconButton>
        <ToolSep />
        <IconButton size="sm" label={t.playPause} disabled={!media} onClick={togglePlay}>
          {playing ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />}
        </IconButton>
        <IconButton size="sm" label={t.addCue} onClick={() => addCue()}>
          <Plus aria-hidden="true" />
        </IconButton>
        <IconButton size="sm" label={t.setStart} disabled={!hasCues} onClick={setStartHere}>
          <CornerDownRight aria-hidden="true" />
        </IconButton>
        <IconButton size="sm" label={t.setEnd} disabled={!hasCues} onClick={setEndHere}>
          <CornerDownLeft aria-hidden="true" />
        </IconButton>
        <IconButton size="sm" label={t.splitCue} disabled={selected.size !== 1} onClick={splitSelected}>
          <Split aria-hidden="true" />
        </IconButton>
        <IconButton size="sm" label={t.mergeCues} disabled={selected.size < 2} onClick={mergeSelected}>
          <Merge aria-hidden="true" />
        </IconButton>
        <IconButton size="sm" variant="danger" label={t.deleteCues} disabled={!hasSel} onClick={deleteSelected}>
          <Trash2 aria-hidden="true" />
        </IconButton>
        <ToolSep />
        <IconButton size="sm" label={t.shiftTimes} disabled={!hasCues} onClick={() => setDialog("shift")}>
          <Timer aria-hidden="true" />
        </IconButton>
        <IconButton size="sm" label={t.fixIssues} disabled={!hasCues} onClick={() => setDialog("fix")}>
          <Wand2 aria-hidden="true" />
        </IconButton>
        <IconButton size="sm" label={t.findReplace} active={findOpen} onClick={() => setFindOpen((x) => !x)}>
          <Search aria-hidden="true" />
        </IconButton>
        <ToolSep />
        <IconButton size="sm" label={t.zoomOut} onClick={() => zoomBy(0.8)}>
          <ZoomOut aria-hidden="true" />
        </IconButton>
        <IconButton size="sm" label={t.zoomIn} onClick={() => zoomBy(1.25)}>
          <ZoomIn aria-hidden="true" />
        </IconButton>
        <ToolSep />
        <div className="w-28 shrink-0">
          <Select size="sm" aria-label={t.saveAs} value={out} options={FORMATS.map((f) => ({ value: f.id, label: f.label }))} onChange={(v) => setOut(v as Fmt)} />
        </div>
        <IconButton size="sm" label={t.properties} active={right} onClick={() => setRight((x) => !x)}>
          <PanelRight aria-hidden="true" />
        </IconButton>
        <span className="ms-3 hidden truncate text-xs text-text-tertiary 2xl:inline">{t.toolbarHint}</span>
      </Toolbar>

      {recovery.offer && (
        <RecoveryBanner
          text={fmt(t.restorePrompt, { n: recovery.offer.data.cues.length, time: new Date(recovery.offer.savedAt).toLocaleString() })}
          restore={t.restore}
          discard={t.discard}
          onRestore={() => restore(true)}
          onDiscard={() => restore(false)}
        />
      )}
      {notice && <Notice text={notice.text} tone={notice.tone} onClose={() => setNotice(null)} closeLabel={t.dismiss} />}

      {!started ? (
        <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-8">
          <div className="mx-auto max-w-xl space-y-4">
            <FileDrop multiple accept=".srt,.vtt,.ass,.ssa,.sbv,.txt,video/*,audio/*" onFiles={(fs) => void takeFiles(fs)} c={c} hint={t.dropHint} sample={sample} sampleLabel={t.trySample} />
            <div className="flex justify-center">
              <Button variant="secondary" size="sm" className="gap-1.5" onClick={newBlank}>
                <FilePlus size={15} aria-hidden="true" />
                {t.newBlank}
              </Button>
            </div>
            <p className="text-center text-xs text-text-tertiary">{t.privacyNote}</p>
          </div>
        </div>
      ) : (
        <div className="relative flex min-h-0 flex-1">
          <div className="flex min-w-0 flex-1 flex-col">
            <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
              {mediaOpen && (
                <div className="flex shrink-0 flex-col border-b border-border lg:w-[40%] lg:max-w-[560px] lg:border-b-0 lg:border-e">
                  {media ? (
                    <>
                      <div className="relative bg-black" dir="ltr">
                        <video
                          ref={videoRef}
                          src={media.url}
                          className={cn("block w-full", media.kind === "audio" ? "h-28 lg:h-40" : "max-h-40 lg:max-h-[45vh]")}
                          playsInline
                          onLoadedMetadata={(e) => {
                            const ms = (e.currentTarget.duration || 0) * 1000;
                            setMediaDur((d) => Math.max(d, isFinite(ms) ? ms : 0));
                          }}
                          onPlay={() => setPlaying(true)}
                          onPause={() => setPlaying(false)}
                          onSeeked={(e) => clock.set(e.currentTarget.currentTime * 1000)}
                          onClick={togglePlay}
                        />
                        <Overlay clock={clock} cues={sorted} />
                      </div>
                      <Transport clock={clock} playing={playing} duration={mediaDur} onToggle={togglePlay} onSeek={seek} t={t} />
                      <p className="truncate px-3 pb-2 text-[11px] text-text-tertiary" dir="auto" title={media.name}>
                        {media.name}
                        {wave === "loading" && ` · ${t.waveLoading}`}
                        {wave === "error" && ` · ${t.waveError}`}
                        {wave === "skipped" && ` · ${t.waveSkipped}`}
                      </p>
                    </>
                  ) : (
                    <button type="button" onClick={() => mediaInput.current?.click()} className="m-3 flex flex-col items-center gap-1.5 rounded-xl border-2 border-dashed border-border px-4 py-6 text-center text-sm text-text-secondary hover:border-brand-primary/50 hover:bg-brand-primary-light/25 lg:py-10">
                      <Video size={22} aria-hidden="true" className="text-brand-primary" />
                      <span className="font-medium text-text-primary">{t.loadMedia}</span>
                      <span className="text-xs text-text-tertiary">{t.loadMediaHint}</span>
                    </button>
                  )}
                </div>
              )}
              <div className="flex min-h-0 min-w-0 flex-1 flex-col">
                {findOpen && (
                  <div className="flex flex-wrap items-center gap-2 border-b border-border bg-surface-section px-2 py-2">
                    <input ref={findRef} className="field h-8 w-40 min-w-0 flex-1 px-2 text-[13px]" placeholder={t.findPlaceholder} aria-label={t.find} value={find} onChange={(e) => setFind(e.target.value)} dir="auto" />
                    <input className="field h-8 w-40 min-w-0 flex-1 px-2 text-[13px]" placeholder={t.replacePlaceholder} aria-label={t.replaceWith} value={repl} onChange={(e) => setRepl(e.target.value)} onKeyDown={(e) => e.key === "Enter" && replaceAll()} dir="auto" />
                    <Check label={t.regex} v={regex} set={setRegex} />
                    <Check label={t.matchCase} v={caseSens} set={setCaseSens} />
                    <Button size="sm" variant="secondary" onClick={replaceAll} disabled={!find || !!regexError}>
                      {selected.size > 1 ? t.replaceInSelected : t.replaceAll}
                    </Button>
                    <span className="text-xs text-text-tertiary" aria-live="polite">
                      {regexError ? <span className="text-semantic-error">{t.badRegex}</span> : find ? fmt(t.matchesN, { n: shown.length }) : ""}
                    </span>
                    <IconButton size="sm" label={t.closeFind} onClick={() => (setFindOpen(false), setFind(""))}>
                      <Close aria-hidden="true" />
                    </IconButton>
                  </div>
                )}
                <CueTable
                  cues={shown}
                  index={numbers}
                  selected={selected}
                  activeId={playing ? activeId : null}
                  overlaps={overlaps}
                  maxCps={maxCps}
                  filtered={findOpen && !!find}
                  onSelect={(id, mode) => {
                    select(id, mode);
                    const cue = hist.value.find((x) => x.id === id);
                    if (cue && mode === "single" && !playing) seek(cue.start);
                  }}
                  onOpen={(id) => {
                    selectOnly(id);
                    setRight(true);
                    requestAnimationFrame(() => textRef.current?.focus());
                  }}
                  labels={{
                    list: t.cueList,
                    num: "#",
                    start: t.colStart,
                    end: t.colEnd,
                    dur: t.colDur,
                    text: t.colText,
                    cps: t.colCps,
                    overlap: t.overlapWarn,
                    tooFast: fmt(t.tooFastWarn, { max: maxCps }),
                    empty: t.noCues,
                    emptyCue: t.emptyCue,
                    noMatches: t.noMatches,
                  }}
                />
              </div>
            </div>
            <div ref={timelineBox} className="h-[150px] shrink-0 border-t border-border">
              <Timeline
                cues={cues}
                selected={selected}
                overlaps={overlaps}
                duration={duration}
                peaks={peaks}
                zoom={zoom}
                setZoom={setZoom}
                clock={clock}
                playing={playing}
                follow={follow}
                dark={dark}
                onSeek={seek}
                onCueTime={onCueTime}
                onSelect={select}
                onAddAt={(ms) => addCue(ms)}
                labels={{ timeline: t.timeline, cueBlock: t.cueBlock }}
              />
            </div>
          </div>

          <SidePanel side="end" open={right} label={t.properties} onClose={() => setRight(false)} width="w-80">
            <PanelTitle
              actions={
                <IconButton size="sm" label={t.closePanel} onClick={() => setRight(false)}>
                  <Close aria-hidden="true" />
                </IconButton>
              }
            >
              {one ? fmt(t.cueN, { n: numbers.get(one.id) ?? "" }) : selected.size > 1 ? fmt(t.selectedN, { n: selected.size }) : t.properties}
            </PanelTitle>
            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-3 text-sm">
              {one ? (
                <>
                  <div className="grid grid-cols-2 gap-2">
                    <TimeInput id="sub-start" t={t} label={t.colStart} value={one.start} onChange={(ms) => update(one.id, { start: ms, end: Math.max(one.end, ms + 100) })} />
                    <TimeInput id="sub-end" t={t} label={t.colEnd} value={one.end} onChange={(ms) => update(one.id, { end: Math.max(one.start + 100, ms) })} />
                  </div>
                  <TimeInput id="sub-dur" t={t} nudge label={t.duration} value={one.end - one.start} onChange={(ms) => update(one.id, { end: one.start + Math.max(100, ms) })} />
                  <div className="flex flex-wrap gap-1.5">
                    <Button size="sm" variant="secondary" onClick={setStartHere}>
                      {t.startHere}
                    </Button>
                    <Button size="sm" variant="secondary" onClick={setEndHere}>
                      {t.endHere}
                    </Button>
                    <Button size="sm" variant="ghost" className="gap-1" onClick={() => playCue(one)}>
                      <Play size={14} aria-hidden="true" />
                      {t.playCue}
                    </Button>
                  </div>
                  <div>
                    <label className="label" htmlFor="sub-text">
                      {t.colText}
                    </label>
                    <Textarea id="sub-text" ref={textRef} rows={4} dir="auto" value={one.text} onChange={(e) => update(one.id, { text: e.target.value }, `text:${one.id}`)} placeholder={t.textPlaceholder} />
                    <CueStats cue={one} maxCps={maxCps} t={t} />
                  </div>
                  {meta.format === "ass" && (
                    <div className="grid grid-cols-2 gap-2">
                      <Input label={t.assStyle} value={one.style ?? ""} onChange={(e) => update(one.id, { style: e.target.value }, `style:${one.id}`)} />
                      <Input label={t.assActor} value={one.actor ?? ""} onChange={(e) => update(one.id, { actor: e.target.value }, `actor:${one.id}`)} />
                      <NumberField label={t.assLayer} value={one.layer ?? 0} min={0} max={99} onChange={(v) => update(one.id, { layer: v ?? 0 })} />
                    </div>
                  )}
                  {meta.format === "vtt" && <Input label={t.vttSettings} value={one.settings ?? ""} dir="ltr" placeholder="align:start line:0" onChange={(e) => update(one.id, { settings: e.target.value || undefined }, `settings:${one.id}`)} />}
                  <div className="flex flex-wrap gap-1.5 border-t border-border pt-3">
                    <Button size="sm" variant="secondary" className="gap-1" onClick={splitSelected}>
                      <Split size={14} aria-hidden="true" />
                      {t.splitCue}
                    </Button>
                    <Button size="sm" variant="danger" className="gap-1" onClick={deleteSelected}>
                      <Trash2 size={14} aria-hidden="true" />
                      {t.deleteCues}
                    </Button>
                  </div>
                </>
              ) : selected.size > 1 ? (
                <div className="space-y-2">
                  <p className="text-text-secondary">{fmt(t.multiHint, { n: selected.size })}</p>
                  <div className="flex flex-wrap gap-1.5">
                    <Button size="sm" variant="secondary" onClick={mergeSelected}>
                      {t.mergeCues}
                    </Button>
                    <Button size="sm" variant="secondary" onClick={() => setDialog("shift")}>
                      {t.shiftTimes}
                    </Button>
                    <Button size="sm" variant="secondary" onClick={() => setDialog("stretch")}>
                      {t.stretchTimes}
                    </Button>
                    <Button size="sm" variant="danger" onClick={deleteSelected}>
                      {t.deleteCues}
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  <p className="text-text-secondary">{hasCues ? t.selectHint : t.emptyHint}</p>
                  {!hasCues && (
                    <Button size="sm" variant="primary" className="gap-1" onClick={() => addCue()}>
                      <Plus size={14} aria-hidden="true" />
                      {t.addCue}
                    </Button>
                  )}
                  <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
                    <dt className="text-text-tertiary">{t.cuesLabel}</dt>
                    <dd className="text-end tabular-nums">{cues.length}</dd>
                    <dt className="text-text-tertiary">{t.lastCueEnds}</dt>
                    <dd className="text-end tabular-nums" dir="ltr">
                      {formatTime(lastEnd, "short")}
                    </dd>
                    <dt className="text-text-tertiary">{t.overlapsLabel}</dt>
                    <dd className={cn("text-end tabular-nums", overlaps.size && "text-semantic-warning")}>{overlaps.size}</dd>
                    <dt className="text-text-tertiary">{t.tooFastLabel}</dt>
                    <dd className={cn("text-end tabular-nums", fastCount && "text-semantic-error")}>{fastCount}</dd>
                    <dt className="text-text-tertiary">{t.sourceFormat}</dt>
                    <dd className="text-end">{FORMATS.find((f) => f.id === meta.format)?.label}</dd>
                  </dl>
                </div>
              )}
              <div className="space-y-3 border-t border-border pt-3">
                <span className="label">{t.settings}</span>
                <NumberField label={t.maxCps} value={maxCps} min={5} max={60} onChange={(v) => v && setMaxCps(v)} suffix={t.cpsUnit} hint={t.maxCpsHint} />
                <NumberField label={t.defaultDur} value={defaultDur} min={300} max={20000} step={100} onChange={(v) => v && setDefaultDur(v)} suffix="ms" />
                <Switch checked={follow} onChange={setFollow} label={t.followPlayback} />
              </div>
            </div>
          </SidePanel>
        </div>
      )}

      <StatusBar>
        {started ? (
          <>
            <ClockText clock={clock} />
            <span>{fmt(t.cuesN, { n: cues.length })}</span>
            {selected.size > 0 && <span>{fmt(t.selectedN, { n: selected.size })}</span>}
            {overlaps.size > 0 && <span className="text-semantic-warning">{fmt(t.overlapsN, { n: overlaps.size })}</span>}
            {fastCount > 0 && <span className="text-semantic-error">{fmt(t.tooFastN, { n: fastCount })}</span>}
            <StatusButton title={t.saveAs} onClick={() => exportAs(out)}>
              <Captions size={13} aria-hidden="true" className="me-1 inline" />
              {fmt(t.saveAsFmt, { fmt: FORMATS.find((f) => f.id === out)!.label })}
            </StatusButton>
            <span dir="ltr">{fmt(t.zoomPx, { n: Math.round(zoom) })}</span>
          </>
        ) : (
          <span>{t.ready}</span>
        )}
        <span className="ms-auto" />
        {started && hasCues && (dirty ? <span className="font-medium text-text-primary">{t.unsavedChanges}</span> : <span>{t.allSaved}</span>)}
        {started && hasCues && recovery.status === "saved" && <span>{t.recoverySaved}</span>}
        {recovery.status === "off" && <span>{t.recoveryOff}</span>}
        <Keyboard size={14} aria-hidden="true" className="hidden shrink-0 sm:block" />
        <StatusButton onClick={() => setDialog("shortcuts")}>{t.shortcuts}</StatusButton>
      </StatusBar>

      <ShiftDialog
        open={dialog === "shift"}
        onClose={() => setDialog(null)}
        t={t}
        hasSel={hasSel}
        onApply={(ms, scope) => {
          apply(shiftCues(hist.value, ms, scopeIds(scope)));
          setDialog(null);
        }}
      />
      <StretchDialog
        open={dialog === "stretch"}
        onClose={() => setDialog(null)}
        t={t}
        a1={stretchA}
        a2={stretchB}
        playhead={Math.round(clock.get())}
        onApply={(a1, b1, a2, b2) => {
          apply(stretchCues(hist.value, a1, b1, a2, b2));
          setDialog(null);
        }}
      />
      <FpsDialog
        open={dialog === "fps"}
        onClose={() => setDialog(null)}
        t={t}
        hasSel={hasSel}
        onApply={(from, to, scope) => {
          apply(convertFps(hist.value, from, to, scopeIds(scope)));
          setDialog(null);
        }}
      />
      <FixDialog
        open={dialog === "fix"}
        onClose={() => setDialog(null)}
        t={t}
        onApply={(o) => {
          const r = fixIssues(hist.value, o);
          const total = r.report.overlaps + r.report.short + r.report.empty + r.report.spaces;
          if (total) apply(r.cues);
          setSelected(new Set());
          setNotice({ text: total ? fmt(t.fixedReport, { overlaps: r.report.overlaps, short: r.report.short, empty: r.report.empty, spaces: r.report.spaces }) : t.nothingToFix });
          setDialog(null);
        }}
      />
      <ShortcutsDialog open={dialog === "shortcuts"} onClose={() => setDialog(null)} title={t.shortcuts} closeLabel={t.dismiss} list={shortcuts} />
      <Dialog open={dialog === "about"} title={t.aboutLimits} onClose={() => setDialog(null)} closeLabel={t.dismiss}>
        <ul className="list-disc space-y-2 ps-5 text-sm text-text-secondary">
          <li>{t.limitLocal}</li>
          <li>{t.limitMedia}</li>
          <li>{t.limitAss}</li>
          <li>{t.limitVtt}</li>
          <li>{t.limitTxt}</li>
          <li>{t.limitRecovery}</li>
        </ul>
      </Dialog>
      {wave === "loading" && (
        <span className="sr-only" role="status">
          <Spinner size="sm" /> {t.waveLoading}
        </span>
      )}
    </EditorFrame>
  );
}

// ---------------------------------------------------------------- small pieces that follow the clock

function ClockText({ clock }: { clock: ReturnType<typeof createClock> }) {
  const ms = useClock(clock, (v) => Math.floor(v / 10) * 10);
  return (
    <span className="font-mono tabular-nums text-text-primary" dir="ltr">
      {formatTime(ms)}
    </span>
  );
}

function Overlay({ clock, cues }: { clock: ReturnType<typeof createClock>; cues: Cue[] }) {
  const ids = useClock(clock, (ms) =>
    cues
      .filter((c) => ms >= c.start && ms < c.end)
      .map((c) => c.id)
      .join(","),
  );
  const active = ids ? cues.filter((c) => ids.split(",").includes(c.id)) : [];
  if (!active.length) return null;
  return (
    <div className="pointer-events-none absolute inset-x-2 bottom-3 flex flex-col items-center gap-1" aria-live="off">
      {active.map((c) => (
        <span key={c.id} dir="auto" className="whitespace-pre-line rounded-sm bg-black/70 px-2 py-0.5 text-center text-[13px] font-medium leading-snug text-white sm:text-[15px]">
          {plainText(c.text)}
        </span>
      ))}
    </div>
  );
}

function Transport({ clock, playing, duration, onToggle, onSeek, t }: { clock: ReturnType<typeof createClock>; playing: boolean; duration: number; onToggle: () => void; onSeek: (ms: number) => void; t: Record<string, string> }) {
  const ms = useClock(clock, (v) => Math.floor(v / 100) * 100);
  return (
    <div className="flex items-center gap-1.5 px-2 py-1.5" dir="ltr">
      <IconButton size="sm" label={t.back1s} onClick={() => onSeek(clock.get() - 1000)}>
        <Undo2 aria-hidden="true" />
      </IconButton>
      <IconButton size="sm" variant="secondary" label={t.playPause} onClick={onToggle}>
        {playing ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />}
      </IconButton>
      <IconButton size="sm" label={t.fwd1s} onClick={() => onSeek(clock.get() + 1000)}>
        <Redo2 aria-hidden="true" />
      </IconButton>
      <div className="min-w-0 flex-1">
        <Slider min={0} max={Math.max(1, Math.round(duration))} step={100} value={Math.min(ms, duration)} onChange={onSeek} thumbLabel={t.seekBar} showValue={false} />
      </div>
      <span className="shrink-0 font-mono text-[11px] tabular-nums text-text-secondary">
        {formatTime(ms, "short")} / {formatTime(duration, "short")}
      </span>
    </div>
  );
}

function CueStats({ cue, maxCps, t }: { cue: Cue; maxCps: number; t: Record<string, string> }) {
  const rate = cps(cue);
  const lines = plainText(cue.text).split("\n");
  const longest = Math.max(0, ...lines.map((l) => l.length));
  return (
    <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-text-tertiary">
      <span>{fmt(t.charsN, { n: visibleChars(cue) })}</span>
      <span className={cn(rate > maxCps && "font-semibold text-semantic-error")}>{fmt(t.cpsN, { n: isFinite(rate) ? rate.toFixed(1) : "-" })}</span>
      <span className={cn(lines.length > 2 && "text-semantic-warning")}>{fmt(t.linesN, { n: lines.length })}</span>
      <span className={cn(longest > 42 && "text-semantic-warning")}>{fmt(t.longestN, { n: longest })}</span>
    </div>
  );
}
