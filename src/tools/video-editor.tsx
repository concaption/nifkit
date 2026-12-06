"use client";
// Video editor: media bin, multi-track timeline, live canvas preview, inspector and ffmpeg.wasm export.
// Pieces live in ./_ed-video-editor/ (model + ffargs are pure and unit-tested).
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Kbd } from "@/components/ui/Kbd";
import { Select } from "@/components/ui/Select";
import { Slider } from "@/components/ui/Slider";
import { cn } from "@/lib/utils";
import { download, fmt, type ToolProps, useRecordFiles } from "./kit";
import { MediaDrop } from "./_media/ui";
import { sampleAudio, sampleFrames, sampleVideo } from "./_media/sample";
import { MediaBin } from "./_ed-video-editor/bin";
import { Engine } from "./_ed-video-editor/engine";
import { ExportDialog } from "./_ed-video-editor/exporter";
import {
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  FolderOpen,
  Magnet,
  Maximize2,
  Minimize2,
  PanelLeft,
  PanelRight,
  Pause,
  Play,
  Plus,
  Redo2,
  Scissors,
  Trash2,
  Type,
  Undo2,
  ZoomIn,
  ZoomOut,
} from "./_ed-video-editor/icons-map";
import { Inspector } from "./_ed-video-editor/inspector";
import { MEDIA_ACCEPT, importFile, isProjectFile, kindOf, makePeaks, makeThumbs, type Runtime } from "./_ed-video-editor/media";
import {
  DEFAULT_TEXT,
  accepts,
  baseClip,
  deleteClips,
  duplicateClip,
  frameSize,
  freeSpot,
  isProject,
  mainClips,
  mainIndexAt,
  mainTrack,
  mediaOf,
  newProject,
  placeAll,
  placeClip,
  projectDuration,
  splitAll,
  splitAt,
  uid,
  updateClip,
  type Aspect,
  type Clip,
  type MediaMeta,
  type Project,
} from "./_ed-video-editor/model";
import { placement, textLayout, type Box } from "./_ed-video-editor/render";
import { Dialog, MenuBar, Sep, type Menu } from "./_ed-video-editor/shell";
import { clearRecovery, loadRecovery, saveRecovery, type Recovery } from "./_ed-video-editor/storage";
import { createClock, fmtTc, useClock, useHistory, type Clock } from "./_ed-video-editor/state";
import { Timeline } from "./_ed-video-editor/timeline";

const MOD = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform) ? "Cmd" : "Ctrl";
const PREVIEW_SHORT = 540;

function clipFor(m: MediaMeta, trackId: string, overlay: boolean): Clip {
  const c = baseClip(trackId, m.kind);
  c.mediaId = m.id;
  c.in = 0;
  c.out = m.kind === "image" ? 5 : Math.max(0.1, m.duration);
  if (overlay) {
    c.scale = m.kind === "video" ? 0.4 : 0.3;
    c.x = 0.75;
    c.y = 0.72;
  }
  return c;
}

export default function VideoEditor({ t, c }: ToolProps) {
  const hist = useHistory(newProject(t.untitled));
  const p = hist.project;
  const rtRef = useRef(new Map<string, Runtime>());
  const [rtVersion, setRtVersion] = useState(0);
  const bump = useCallback(() => setRtVersion((v) => v + 1), []);
  const [started, setStarted] = useState(false);
  const [recovery, setRecovery] = useState<Recovery | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [selTrans, setSelTrans] = useState<string | null>(null);
  const [pps, setPps] = useState(60);
  const [snapping, setSnapping] = useState(true);
  const [full, setFull] = useState(false);
  const [panel, setPanel] = useState<null | "bin" | "props">(null);
  const [dialog, setDialog] = useState<null | "export" | "keys" | "about">(null);
  const [playing, setPlaying] = useState(false);
  const [importing, setImporting] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);
  const [savedP, setSavedP] = useState<Project>(p);
  const [recoveredAt, setRecoveredAt] = useState<number | null>(null);
  const [dropOver, setDropOver] = useState(false);
  const clock = useMemo(createClock, []);
  const root = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<Engine | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const record = useRecordFiles({ accept: MEDIA_ACCEPT, multiple: true, restore: (fs) => void handleFiles(fs) });
  const projectInput = useRef<HTMLInputElement>(null);
  const relinkInput = useRef<HTMLInputElement>(null);
  const sampleFlag = useRef(false);
  const dirty = started && p !== savedP;
  const rt = rtRef.current;

  /* ---------- recovery ---------- */
  useEffect(() => {
    void loadRecovery().then((r) => r && r.project.clips.length + r.project.media.length > 0 && setRecovery(r));
  }, []);
  useEffect(() => {
    if (!dirty) return;
    const id = setTimeout(() => void saveRecovery(p).then((ok) => ok && setRecoveredAt(Date.now())), 1500);
    return () => clearTimeout(id);
  }, [p, dirty]);
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  /* ---------- engine ---------- */
  useEffect(() => {
    if (!started || !canvasRef.current || !hostRef.current) return;
    const e = new Engine(canvasRef.current, hostRef.current);
    e.onTime = (x) => clock.set(x);
    e.onPlayState = setPlaying;
    engineRef.current = e;
    return () => {
      e.destroy();
      engineRef.current = null;
    };
  }, [started, clock]);
  const frame = useMemo(() => frameSize(p, PREVIEW_SHORT), [p]);
  useEffect(() => {
    engineRef.current?.setSize(frame.w, frame.h);
  }, [frame.w, frame.h, started]);
  useEffect(() => {
    const e = engineRef.current;
    if (!e) return;
    e.setProject(p, rtRef.current);
    if (clock.get() > projectDuration(p)) e.seek(projectDuration(p));
  }, [p, rtVersion, started, clock]);
  // Revoke object URLs when the editor goes away.
  useEffect(() => () => rtRef.current.forEach((r) => URL.revokeObjectURL(r.url)), []);

  const seek = useCallback((x: number) => engineRef.current?.seek(x), []);
  const togglePlay = useCallback(() => engineRef.current?.toggle(), []);

  /* ---------- media import ---------- */
  const enrich = useCallback(
    (m: MediaMeta, r: Runtime) => {
      if (m.kind === "video")
        void makeThumbs(r.url, m.duration, (list) => {
          r.thumbs = list;
          bump();
        }).catch(() => {});
      if (m.kind === "audio")
        void makePeaks(r.file)
          .then((pk) => {
            r.peaks = pk;
            bump();
          })
          .catch(() => {});
    },
    [bump],
  );

  /** Import media files. Files whose name matches a missing project file re-link it. Returns the new media. */
  const importMedia = useCallback(
    async (files: File[]): Promise<MediaMeta[]> => {
      const media = files.filter((f) => kindOf(f));
      const bad = files.filter((f) => !kindOf(f) && !isProjectFile(f));
      if (bad.length) setNotice(fmt(t.unsupportedFiles, { names: bad.map((f) => f.name).join(", ") }));
      const added: MediaMeta[] = [];
      setImporting((n) => n + media.length);
      for (const f of media) {
        const cur = hist.get();
        const relink = cur.media.find((m) => !rtRef.current.has(m.id) && m.name === f.name);
        try {
          const { meta, rt: r } = await importFile(f, relink?.id);
          rtRef.current.set(meta.id, r);
          const now = hist.get();
          if (relink) hist.silent({ ...now, media: now.media.map((m) => (m.id === meta.id ? { ...meta } : m)) });
          else {
            hist.commit({ ...now, media: [...now.media, meta] });
            added.push(meta);
          }
          enrich(meta, r);
          bump();
        } catch {
          setNotice(fmt(t.cannotRead, { name: f.name }));
        } finally {
          setImporting((n) => n - 1);
        }
      }
      return added;
    },
    [hist, enrich, bump, t],
  );

  /** Put media on the timeline: videos and images end to end on the main track, audio on the first audio track. */
  const autoPlace = useCallback(
    (list: MediaMeta[]) => {
      let q = hist.get();
      const audio = q.tracks.find((x) => x.kind === "audio")!;
      for (const m of list) {
        if (m.kind === "audio") {
          const cl = clipFor(m, audio.id, false);
          q = placeClip(q, cl, audio.id, { start: freeSpot(q, audio.id, 0, cl.out) });
        } else q = placeClip(q, clipFor(m, mainTrack(q).id, false), mainTrack(q).id, {});
      }
      hist.commit(q);
    },
    [hist],
  );

  const openProjectFile = useCallback(
    async (f: File) => {
      try {
        const data = JSON.parse(await f.text());
        if (!isProject(data)) throw new Error("shape");
        if (dirty && !window.confirm(t.replaceConfirm)) return;
        // Keep files already in memory when names and sizes match.
        const next = new Map<string, Runtime>();
        for (const m of data.media) {
          const hit = [...rtRef.current.values()].find((r) => r.file.name === m.name && r.file.size === m.size);
          if (hit) next.set(m.id, hit);
        }
        rtRef.current.forEach((r) => ![...next.values()].includes(r) && URL.revokeObjectURL(r.url));
        rtRef.current = next;
        engineRef.current?.pause();
        hist.reset(data);
        setSavedP(data);
        setSelected([]);
        setSelTrans(null);
        setStarted(true);
        bump();
        const missing = data.media.filter((m) => !next.has(m.id)).length;
        setNotice(missing ? fmt(t.relinkNeeded, { n: missing }) : null);
        engineRef.current?.seek(0);
      } catch {
        setNotice(t.badProject);
      }
    },
    [dirty, hist, bump, t],
  );

  const handleFiles = useCallback(
    async (files: File[], opts?: { trackId?: string; time?: number }) => {
      const proj = files.find(isProjectFile);
      if (proj) return openProjectFile(proj);
      setStarted(true);
      const wasEmpty = hist.get().clips.length === 0;
      const added = await importMedia(files);
      if (!added.length) return;
      if (opts?.trackId != null) {
        let q = hist.get();
        let at = opts.time ?? 0;
        for (const m of added) {
          const tr = q.tracks.find((x) => x.id === opts.trackId);
          const target = tr && accepts(tr, m.kind) ? tr : q.tracks.find((x) => accepts(x, m.kind))!;
          const cl = clipFor(m, target.id, target.kind === "overlay");
          q = target.kind === "main" ? placeClip(q, cl, target.id, { index: mainIndexAt(q, at) }) : placeClip(q, cl, target.id, { start: at });
          at += m.kind === "image" ? 5 : m.duration;
        }
        hist.commit(q);
      } else if (wasEmpty) autoPlace(added);
    },
    [openProjectFile, importMedia, autoPlace, hist],
  );

  /* ---------- sample project ---------- */
  const sampleFiles = useCallback(async () => {
    const [vid, frames] = await Promise.all([sampleVideo(4), sampleFrames(4)]);
    sampleFlag.current = true;
    return [vid, frames[2], sampleAudio()];
  }, []);

  const startFiles = useCallback(
    async (files: File[]) => {
      if (!sampleFlag.current) return handleFiles(files);
      sampleFlag.current = false;
      setStarted(true);
      const added = await importMedia(files);
      const [vid, img, aud] = [added.find((m) => m.kind === "video"), added.find((m) => m.kind === "image"), added.find((m) => m.kind === "audio")];
      let q = hist.get();
      const main = mainTrack(q).id;
      const ov = q.tracks.find((x) => x.kind === "overlay")!.id;
      const au = q.tracks.find((x) => x.kind === "audio")!.id;
      if (vid) q = placeClip(q, clipFor(vid, main, false), main, {});
      if (img) q = placeClip(q, { ...clipFor(img, main, false), out: 3, fit: "fill", transition: { type: "fade", dur: 0.6 }, fadeOut: 0.5 }, main, {});
      q = placeClip(q, { ...baseClip(ov, "text"), start: 0.3, in: 0, out: 3.2, y: 0.8, fadeIn: 0.4, fadeOut: 0.4, textStyle: { ...DEFAULT_TEXT, text: t.sampleTitle, size: 0.07, box: true } }, ov, { start: 0.3 });
      if (aud) q = placeClip(q, { ...clipFor(aud, au, false), out: 6.4, volume: 0.45, fadeIn: 0.5, fadeOut: 1 }, au, { start: 0 });
      hist.commit({ ...q, name: t.sampleName });
    },
    [handleFiles, importMedia, hist, t],
  );

  /* ---------- edit actions ---------- */
  const sel = selected.filter((id) => p.clips.some((x) => x.id === id));
  const doDelete = useCallback(
    (ripple: boolean) => {
      const ids = selected.filter((id) => hist.get().clips.some((x) => x.id === id));
      if (!ids.length) return;
      hist.commit(deleteClips(hist.get(), ids, ripple));
      setSelected([]);
    },
    [selected, hist],
  );
  const doSplit = useCallback(() => {
    const q = hist.get();
    const at = clock.get();
    if (selected.length === 1) {
      const r = splitAt(q, selected[0], at);
      if (r.p !== q) {
        hist.commit(r.p);
        if (r.right) setSelected([r.right]);
        return;
      }
    }
    const n = splitAll(q, at);
    if (n !== q) hist.commit(n);
  }, [selected, hist, clock]);
  const doDuplicate = useCallback(() => {
    if (selected.length !== 1) return;
    const r = duplicateClip(hist.get(), selected[0]);
    if (r.id) {
      hist.commit(r.p);
      setSelected([r.id]);
    }
  }, [selected, hist]);
  const addText = useCallback(() => {
    setStarted(true);
    const q = hist.get();
    const ov = q.tracks.find((x) => x.kind === "overlay")!;
    const cl: Clip = { ...baseClip(ov.id, "text"), in: 0, out: 3, textStyle: { ...DEFAULT_TEXT, text: t.defaultText } };
    const next = placeClip(q, cl, ov.id, { start: clock.get() });
    const placedId = next.clips.find((x) => x.id === cl.id) ? cl.id : null;
    hist.commit(next);
    if (placedId) setSelected([placedId]);
    setSelTrans(null);
  }, [hist, clock, t]);
  const addTrack = (kind: "overlay" | "audio") => {
    const q = hist.get();
    const tr = { id: uid("tr"), kind };
    // Overlay tracks go on top, audio tracks at the bottom.
    hist.commit({ ...q, tracks: kind === "overlay" ? [tr, ...q.tracks] : [...q.tracks, tr] });
  };
  const addMedia = (m: MediaMeta, overlay: boolean) => {
    const q = hist.get();
    if (m.kind === "audio") {
      const au = q.tracks.find((x) => x.kind === "audio")!;
      const cl = clipFor(m, au.id, false);
      hist.commit(placeClip(q, cl, au.id, { start: clock.get() }));
      setSelected([cl.id]);
    } else if (overlay) {
      const ov = q.tracks.find((x) => x.kind === "overlay")!;
      const cl = clipFor(m, ov.id, true);
      hist.commit(placeClip(q, cl, ov.id, { start: clock.get() }));
      setSelected([cl.id]);
    } else {
      const cl = clipFor(m, mainTrack(q).id, false);
      hist.commit(placeClip(q, cl, mainTrack(q).id, {}));
      setSelected([cl.id]);
    }
    setPanel(null);
  };
  const removeMedia = (m: MediaMeta) => {
    const q = hist.get();
    const used = q.clips.some((x) => x.mediaId === m.id);
    if (used && !window.confirm(t.removeMediaConfirm)) return;
    hist.commit({ ...q, media: q.media.filter((x) => x.id !== m.id), clips: q.clips.filter((x) => x.mediaId !== m.id) });
    const r = rtRef.current.get(m.id);
    if (r) {
      rtRef.current.delete(m.id);
      URL.revokeObjectURL(r.url);
      bump();
    }
  };
  const newBlank = () => {
    if (dirty && !window.confirm(t.replaceConfirm)) return;
    engineRef.current?.pause();
    const np = newProject(t.untitled);
    hist.reset(np);
    setSavedP(np);
    setSelected([]);
    setSelTrans(null);
    setStarted(true);
    void clearRecovery();
    setRecovery(null);
    engineRef.current?.seek(0);
  };
  const saveProject = () => {
    const q = hist.get();
    download(JSON.stringify(q, null, 2), `${(q.name || "video").replace(/[\\/:*?"<>|]+/g, "-")}.video-project.json`, "application/json");
    setSavedP(q);
  };
  const setAspect = (a: Aspect) => hist.commit({ ...hist.get(), aspect: a });
  const fitZoom = () => {
    const d = projectDuration(hist.get());
    const w = (root.current?.clientWidth ?? 800) - 120;
    setPps(Math.max(4, Math.min(400, d ? w / d : 60)));
  };
  const step = (d: number) => {
    engineRef.current?.pause();
    seek(Math.max(0, clock.get() + d));
  };
  const toggleMute = () => {
    if (selected.length !== 1) return;
    const cl = hist.get().clips.find((x) => x.id === selected[0]);
    if (cl && (cl.kind === "video" || cl.kind === "audio")) hist.commit(updateClip(hist.get(), cl.id, { muted: !cl.muted }));
  };

  /* ---------- keyboard ---------- */
  const keyRef = useRef<(e: KeyboardEvent) => void>(() => {});
  keyRef.current = (e: KeyboardEvent) => {
    if (!started || dialog) return;
    const el = document.activeElement as HTMLElement | null;
    const inside = full || (root.current && el && root.current.contains(el));
    if (!inside) return;
    const target = e.target as HTMLElement;
    if (target.closest("input, textarea, select, [contenteditable=true], [role=menu], [role=listbox]")) return;
    const mod = e.ctrlKey || e.metaKey;
    const k = e.key;
    const onSlider = !!target.closest("[role=slider]") && !target.closest("[data-track]");
    const run = (f: () => void) => {
      e.preventDefault();
      f();
    };
    if (mod && k.toLowerCase() === "z") return run(() => (e.shiftKey ? hist.redo() : hist.undo()));
    if (mod && k.toLowerCase() === "y") return run(hist.redo);
    if (mod && k.toLowerCase() === "s") return run(saveProject);
    if (mod && k.toLowerCase() === "e") return run(() => setDialog("export"));
    if (mod && k.toLowerCase() === "i") return run(() => fileInput.current?.click());
    if (mod && k.toLowerCase() === "d") return run(doDuplicate);
    if (mod && k.toLowerCase() === "a") return run(() => setSelected(hist.get().clips.map((x) => x.id)));
    if (mod) return;
    if (k === " ") return run(togglePlay);
    if (onSlider) return;
    switch (k) {
      case "k":
      case "K":
        return run(() => engineRef.current?.pause());
      case "l":
      case "L":
        return run(() => engineRef.current?.play());
      case "j":
      case "J":
        return run(() => step(-1));
      case "ArrowLeft":
        return run(() => step(e.shiftKey ? -1 : -1 / 30));
      case "ArrowRight":
        return run(() => step(e.shiftKey ? 1 : 1 / 30));
      case "Home":
        return run(() => seek(0));
      case "End":
        return run(() => seek(projectDuration(hist.get())));
      case "s":
      case "S":
        return run(doSplit);
      case "Delete":
      case "Backspace":
        return run(() => doDelete(e.shiftKey));
      case "t":
      case "T":
        return run(addText);
      case "m":
      case "M":
        return run(toggleMute);
      case "n":
      case "N":
        return run(() => setSnapping((v) => !v));
      case "+":
      case "=":
        return run(() => setPps((v) => Math.min(400, v * 1.25)));
      case "-":
        return run(() => setPps((v) => Math.max(4, v / 1.25)));
      case "f":
      case "F":
        return run(() => setFull((v) => !v));
      case "Escape":
        if (full) return run(() => setFull(false));
        return run(() => {
          setSelected([]);
          setSelTrans(null);
        });
    }
  };
  useEffect(() => {
    const on = (e: KeyboardEvent) => keyRef.current(e);
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, []);
  useEffect(() => {
    if (!full) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => void (document.body.style.overflow = prev);
  }, [full]);

  /* ---------- menus ---------- */
  const hasSel = sel.length > 0;
  const menus: Menu[] = [
    {
      label: t.menuFile,
      items: [
        { label: t.newProject, onClick: newBlank },
        { label: t.importMedia, shortcut: `${MOD}+I`, onClick: () => fileInput.current?.click() },
        { label: t.openProject, onClick: () => projectInput.current?.click() },
        { label: t.saveProject, shortcut: `${MOD}+S`, onClick: saveProject },
        "sep",
        { label: t.relink, onClick: () => relinkInput.current?.click(), disabled: !p.media.some((m) => !rt.has(m.id)) },
        "sep",
        { label: t.exportVideo, shortcut: `${MOD}+E`, onClick: () => setDialog("export"), disabled: projectDuration(p) <= 0 },
      ],
    },
    {
      label: t.menuEdit,
      items: [
        { label: t.undo, shortcut: `${MOD}+Z`, onClick: hist.undo, disabled: !hist.canUndo },
        { label: t.redo, shortcut: `${MOD}+Shift+Z`, onClick: hist.redo, disabled: !hist.canRedo },
        "sep",
        { label: t.split, shortcut: "S", onClick: doSplit },
        { label: t.duplicate, shortcut: `${MOD}+D`, onClick: doDuplicate, disabled: sel.length !== 1 },
        { label: t.delete, shortcut: "Del", onClick: () => doDelete(false), disabled: !hasSel },
        { label: t.rippleDelete, shortcut: "Shift+Del", onClick: () => doDelete(true), disabled: !hasSel },
        "sep",
        { label: t.selectAll, shortcut: `${MOD}+A`, onClick: () => setSelected(p.clips.map((x) => x.id)) },
        { label: t.deselect, shortcut: "Esc", onClick: () => setSelected([]) },
      ],
    },
    {
      label: t.menuView,
      items: [
        { label: t.zoomIn, shortcut: "+", onClick: () => setPps((v) => Math.min(400, v * 1.25)) },
        { label: t.zoomOut, shortcut: "-", onClick: () => setPps((v) => Math.max(4, v / 1.25)) },
        { label: t.zoomFit, onClick: fitZoom },
        "sep",
        { label: t.snapping, shortcut: "N", checked: snapping, onClick: () => setSnapping((v) => !v) },
        { label: t.fullScreen, shortcut: "F", checked: full, onClick: () => setFull((v) => !v) },
        "sep",
        { label: t.showMedia, onClick: () => setPanel("bin") },
        { label: t.showProperties, onClick: () => setPanel("props") },
      ],
    },
    {
      label: t.menuInsert,
      items: [
        { label: t.addText, shortcut: "T", onClick: addText },
        { label: t.importMedia, onClick: () => fileInput.current?.click() },
        "sep",
        { label: t.addOverlayTrack, onClick: () => addTrack("overlay") },
        { label: t.addAudioTrack, onClick: () => addTrack("audio") },
      ],
    },
    {
      label: t.menuPlayback,
      items: [
        { label: playing ? t.pause : t.play, shortcut: "Space", onClick: togglePlay },
        { label: t.toStart, shortcut: "Home", onClick: () => seek(0) },
        { label: t.toEnd, shortcut: "End", onClick: () => seek(projectDuration(hist.get())) },
        { label: t.frameBack, shortcut: "←", onClick: () => step(-1 / 30) },
        { label: t.frameForward, shortcut: "→", onClick: () => step(1 / 30) },
      ],
    },
    {
      label: t.menuHelp,
      items: [
        { label: t.shortcuts, onClick: () => setDialog("keys") },
        { label: t.aboutLimits, onClick: () => setDialog("about") },
      ],
    },
  ];

  /* ---------- hidden inputs ---------- */
  const inputs = (
    <>
      <input
        ref={fileInput}
        type="file"
        hidden
        multiple
        accept={MEDIA_ACCEPT}
        onChange={(e) => {
          void handleFiles(record(e.target.files));
          e.target.value = "";
        }}
      />
      <input
        ref={projectInput}
        type="file"
        hidden
        accept=".json,application/json"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void openProjectFile(f);
          e.target.value = "";
        }}
      />
      <input
        ref={relinkInput}
        type="file"
        hidden
        multiple
        accept={MEDIA_ACCEPT}
        onChange={(e) => {
          void importMedia(Array.from(e.target.files ?? [])).then(() => {
            const left = hist.get().media.filter((m) => !rtRef.current.has(m.id)).length;
            setNotice(left ? fmt(t.relinkNeeded, { n: left }) : t.relinked);
          });
          e.target.value = "";
        }}
      />
    </>
  );

  /* ---------- start screen ---------- */
  if (!started) {
    return (
      <div className="space-y-4">
        {recovery && (
          <div className="panel flex flex-wrap items-center gap-3" role="status">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium text-text-primary">{t.restoreTitle}</p>
              <p className="text-xs text-text-tertiary">{fmt(t.restoreBody, { name: recovery.project.name, when: new Date(recovery.savedAt).toLocaleString() })}</p>
            </div>
            <Button
              variant="primary"
              size="sm"
              onClick={() => {
                hist.reset(recovery.project);
                setSavedP(recovery.project);
                setStarted(true);
                setRecovery(null);
                if (recovery.project.media.length) setNotice(fmt(t.relinkNeeded, { n: recovery.project.media.length }));
              }}
            >
              {t.restore}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                void clearRecovery();
                setRecovery(null);
              }}
            >
              {t.discard}
            </Button>
          </div>
        )}
        <MediaDrop accept={MEDIA_ACCEPT} multiple onFiles={(f) => void startFiles(f)} c={c} hint={t.dropHint} make={sampleFiles} label={t.trySample} busyLabel={t.makingSample} failLabel={t.sampleFailed} />
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" className="gap-1.5" onClick={newBlank}>
            <Plus size={15} aria-hidden="true" />
            {t.newBlank}
          </Button>
          <Button variant="ghost" className="gap-1.5" onClick={() => projectInput.current?.click()}>
            <FolderOpen size={15} aria-hidden="true" />
            {t.openProject}
          </Button>
        </div>
        <p className="text-xs text-text-tertiary">{t.startNote}</p>
        {notice && <p className="text-sm text-semantic-warning">{notice}</p>}
        {inputs}
      </div>
    );
  }

  /* ---------- editor ---------- */
  const selClip = sel.length === 1 ? p.clips.find((x) => x.id === sel[0]) : undefined;
  return (
    <div
      ref={root}
      tabIndex={-1}
      className={cn("flex flex-col overflow-hidden text-text-primary outline-none", full ? "fixed inset-0 z-50 bg-surface-page" : "relative h-[min(80vh,900px)] min-h-[560px] rounded-2xl border border-border bg-surface-card shadow-xs")}
      onPointerDown={(e) => {
        const tg = e.target as HTMLElement;
        if (!tg.closest("button, input, textarea, select, a, [tabindex]:not([tabindex='-1'])")) root.current?.focus({ preventScroll: true });
      }}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes("Files")) {
          e.preventDefault();
          setDropOver(true);
        }
      }}
      onDragLeave={(e) => {
        if (!root.current?.contains(e.relatedTarget as Node)) setDropOver(false);
      }}
      onDrop={(e) => {
        setDropOver(false);
        if (!e.dataTransfer.files.length) return;
        e.preventDefault();
        void handleFiles(record(e.dataTransfer.files));
      }}
    >
      {/* Menu + toolbar */}
      <div className="flex shrink-0 items-center gap-0.5 overflow-x-auto border-b border-border bg-surface-card px-1.5 py-1 [scrollbar-width:thin]">
        <MenuBar menus={menus} />
        <Sep />
        <IconButton size="sm" label={`${t.undo} (${MOD}+Z)`} disabled={!hist.canUndo} onClick={hist.undo}>
          <Undo2 size={15} aria-hidden="true" />
        </IconButton>
        <IconButton size="sm" label={`${t.redo} (${MOD}+Shift+Z)`} disabled={!hist.canRedo} onClick={hist.redo}>
          <Redo2 size={15} aria-hidden="true" />
        </IconButton>
        <Sep />
        <IconButton size="sm" label={t.showMedia} className="lg:hidden" active={panel === "bin"} onClick={() => setPanel(panel === "bin" ? null : "bin")}>
          <PanelLeft size={15} aria-hidden="true" />
        </IconButton>
        <IconButton size="sm" label={t.showProperties} className="lg:hidden" active={panel === "props"} onClick={() => setPanel(panel === "props" ? null : "props")}>
          <PanelRight size={15} aria-hidden="true" />
        </IconButton>
        <span className="hidden truncate px-2 text-xs text-text-tertiary xl:inline" dir="auto">
          {p.name}
        </span>
        <div className="min-w-2 flex-1" />
        <Button size="sm" variant="primary" className="shrink-0 gap-1.5" disabled={projectDuration(p) <= 0} onClick={() => setDialog("export")}>
          <Download size={14} aria-hidden="true" />
          {t.export}
        </Button>
        <IconButton size="sm" label={full ? t.exitFullScreen : t.fullScreen} onClick={() => setFull((v) => !v)}>
          {full ? <Minimize2 size={15} aria-hidden="true" /> : <Maximize2 size={15} aria-hidden="true" />}
        </IconButton>
      </div>

      {notice && (
        <div className="flex shrink-0 items-center gap-2 border-b border-border bg-semantic-warning/10 px-3 py-1.5 text-xs text-text-primary" role="status">
          <span className="min-w-0 flex-1">{notice}</span>
          {p.media.some((m) => !rt.has(m.id)) && (
            <Button size="sm" variant="secondary" onClick={() => relinkInput.current?.click()}>
              {t.relink}
            </Button>
          )}
          <Button size="sm" variant="ghost" onClick={() => setNotice(null)}>
            {t.dismiss}
          </Button>
        </div>
      )}

      {/* Bin | preview | inspector */}
      <div className="relative flex min-h-0 flex-1">
        <aside
          className={cn(
            "min-h-0 w-64 shrink-0 border-e border-border bg-surface-card",
            panel === "bin" ? "absolute inset-y-0 start-0 z-40 flex w-[85%] max-w-xs flex-col shadow-elevated" : "hidden lg:flex lg:flex-col",
          )}
          aria-label={t.mediaBin}
        >
          <MediaBin
            t={t}
            p={p}
            rt={rt}
            busy={importing}
            onFiles={(f) => void handleFiles(f)}
            onAdd={(m) => addMedia(m, false)}
            onOverlay={(m) => addMedia(m, true)}
            onRemove={removeMedia}
            onRelink={() => relinkInput.current?.click()}
          />
        </aside>
        <div className="flex min-w-0 flex-1 flex-col">
          <Preview t={t} engineRef={engineRef} canvasRef={canvasRef} frame={frame} hist={hist} selClip={selClip} setSelected={setSelected} clock={clock} rtVersion={rtVersion} />
          <div className="flex shrink-0 flex-wrap items-center gap-1 border-t border-border px-2 py-1">
            <IconButton size="sm" label={t.frameBack} onClick={() => step(-1 / 30)}>
              <ChevronLeft size={16} aria-hidden="true" />
            </IconButton>
            <IconButton size="md" variant="secondary" label={playing ? `${t.pause} (Space)` : `${t.play} (Space)`} onClick={togglePlay}>
              {playing ? <Pause size={16} aria-hidden="true" /> : <Play size={16} aria-hidden="true" />}
            </IconButton>
            <IconButton size="sm" label={t.frameForward} onClick={() => step(1 / 30)}>
              <ChevronRight size={16} aria-hidden="true" />
            </IconButton>
            <TimeReadout clock={clock} dur={projectDuration(p)} />
            <div className="flex-1" />
            <Select
              size="sm"
              aria-label={t.aspect}
              value={p.aspect}
              onChange={(v) => setAspect(v as Aspect)}
              containerClassName="w-32"
              options={[
                { value: "16:9", label: "16:9" },
                { value: "9:16", label: "9:16" },
                { value: "1:1", label: "1:1" },
                { value: "4:5", label: "4:5" },
                { value: "original", label: t.aspectOriginal },
              ]}
            />
          </div>
        </div>
        <aside
          className={cn(
            "min-h-0 w-72 shrink-0 overflow-y-auto border-s border-border bg-surface-card",
            panel === "props" ? "absolute inset-y-0 end-0 z-40 block w-[88%] max-w-sm shadow-elevated" : "hidden lg:block",
          )}
          aria-label={t.properties}
        >
          <Inspector t={t} hist={hist} selected={sel} selTrans={selTrans} onDelete={() => doDelete(false)} onDuplicate={doDuplicate} />
        </aside>
        {panel && <button type="button" aria-label={t.closePanel} className="absolute inset-0 z-30 bg-black/20 lg:hidden" onClick={() => setPanel(null)} />}
      </div>

      {/* Timeline toolbar */}
      <div className="flex shrink-0 items-center gap-0.5 overflow-x-auto border-t border-border bg-surface-card px-1.5 py-1 [scrollbar-width:thin]">
        <IconButton size="sm" label={`${t.split} (S)`} onClick={doSplit}>
          <Scissors size={15} aria-hidden="true" />
        </IconButton>
        <IconButton size="sm" label={`${t.duplicate} (${MOD}+D)`} disabled={sel.length !== 1} onClick={doDuplicate}>
          <Copy size={15} aria-hidden="true" />
        </IconButton>
        <IconButton size="sm" variant="danger" label={`${t.delete} (Del)`} disabled={!hasSel} onClick={() => doDelete(false)}>
          <Trash2 size={15} aria-hidden="true" />
        </IconButton>
        <Button size="sm" variant="ghost" className="shrink-0 px-2 text-xs" disabled={!hasSel} onClick={() => doDelete(true)}>
          {t.rippleDelete}
        </Button>
        <Sep />
        <IconButton size="sm" label={`${t.addText} (T)`} onClick={addText}>
          <Type size={15} aria-hidden="true" />
        </IconButton>
        <IconButton size="sm" label={`${t.snapping} (N)`} active={snapping} onClick={() => setSnapping((v) => !v)}>
          <Magnet size={15} aria-hidden="true" />
        </IconButton>
        <div className="min-w-2 flex-1" />
        <IconButton size="sm" label={t.zoomOut} onClick={() => setPps((v) => Math.max(4, v / 1.25))}>
          <ZoomOut size={15} aria-hidden="true" />
        </IconButton>
        <div className="hidden w-28 shrink-0 sm:block">
          <Slider value={Math.log(pps)} min={Math.log(4)} max={Math.log(400)} step={0.01} onChange={(v) => setPps(Math.exp(v))} showValue={false} thumbLabel={t.timelineZoom} />
        </div>
        <IconButton size="sm" label={t.zoomIn} onClick={() => setPps((v) => Math.min(400, v * 1.25))}>
          <ZoomIn size={15} aria-hidden="true" />
        </IconButton>
        <Button size="sm" variant="ghost" className="shrink-0 px-2 text-xs" onClick={fitZoom}>
          {t.zoomFit}
        </Button>
      </div>
      <div className="h-[34%] min-h-[150px] shrink-0 border-t border-border">
        <Timeline
          t={t}
          hist={hist}
          rt={rt}
          rtVersion={rtVersion}
          clock={clock}
          playing={playing}
          seek={seek}
          selected={sel}
          setSelected={(ids) => {
            setSelected(ids);
            if (ids.length) setSelTrans(null);
          }}
          selTrans={selTrans}
          setSelTrans={(id) => {
            setSelTrans(id);
            if (id && window.innerWidth < 1024) setPanel("props");
          }}
          pps={pps}
          setPps={setPps}
          snapping={snapping}
          onDropMedia={(id, trackId, time) => {
            const q = hist.get();
            const m = mediaOf(q, id);
            const tr = q.tracks.find((x) => x.id === trackId);
            if (!m || !tr) return;
            const target = accepts(tr, m.kind) ? tr : q.tracks.find((x) => accepts(x, m.kind))!;
            const cl = clipFor(m, target.id, target.kind === "overlay");
            hist.commit(target.kind === "main" ? placeClip(q, cl, target.id, { index: mainIndexAt(q, time) }) : placeClip(q, cl, target.id, { start: time }));
            setSelected([cl.id]);
          }}
          onDropFiles={(files, trackId, time) => void handleFiles(files, { trackId, time })}
        />
      </div>

      {/* Status bar */}
      <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-0.5 border-t border-border bg-surface-card px-3 py-1 text-[11px] text-text-tertiary">
        <span className="tabular-nums">{fmt(t.frameLabel, { a: p.aspect === "original" ? t.aspectOriginal : p.aspect, w: frameSize(p, "source").w, h: frameSize(p, "source").h })}</span>
        <span className="hidden tabular-nums sm:inline">{fmt(t.zoomLabel, { n: Math.round(pps) })}</span>
        <span>{sel.length ? fmt(t.nSelected, { n: sel.length }) : selTrans ? t.transition : t.nothingSelected}</span>
        <span className="hidden sm:inline">{snapping ? t.snapOn : t.snapOff}</span>
        <div className="flex-1" />
        <span className={cn(dirty && "font-medium text-text-secondary")}>{dirty ? t.unsaved : t.allSaved}</span>
        {recoveredAt && dirty && <span className="hidden md:inline">{t.recoverySaved}</span>}
        <span className="hidden lg:inline">{t.localOnly}</span>
      </div>

      {dropOver && (
        <div className="pointer-events-none absolute inset-0 z-50 grid place-items-center bg-brand-primary-light/70 text-sm font-semibold text-brand-primary">
          {t.dropToImport}
        </div>
      )}
      <div ref={hostRef} aria-hidden="true" className="pointer-events-none absolute h-px w-px overflow-hidden opacity-0" />
      {inputs}

      {dialog === "export" && (
        <ExportDialog
          t={t}
          c={c}
          p={p}
          rt={rt}
          engine={engineRef.current}
          onClose={() => setDialog(null)}
          onExported={() => {
            /* exporting does not save the project file */
          }}
        />
      )}
      {dialog === "keys" && <ShortcutsDialog t={t} onClose={() => setDialog(null)} />}
      {dialog === "about" && (
        <Dialog title={t.aboutLimits} onClose={() => setDialog(null)} closeLabel={t.close}>
          <ul className="list-disc space-y-2 ps-5 text-sm text-text-secondary">
            {[t.limit1, t.limit2, t.limit3, t.limit4, t.limit5, t.limit6].map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ul>
        </Dialog>
      )}
    </div>
  );
}

function TimeReadout({ clock, dur }: { clock: Clock; dur: number }) {
  const now = useClock(clock);
  return (
    <span className="ms-1 font-mono text-xs tabular-nums text-text-secondary" dir="ltr" aria-live="off">
      <span className="text-text-primary">{fmtTc(now)}</span> / {fmtTc(dur)}
    </span>
  );
}

/* ---------- preview with on-canvas moving and resizing of overlays ---------- */

function Preview({
  t,
  engineRef,
  canvasRef,
  frame,
  hist,
  selClip,
  setSelected,
  clock,
  rtVersion,
}: {
  t: Record<string, string>;
  engineRef: React.RefObject<Engine | null>;
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  frame: { w: number; h: number };
  hist: ReturnType<typeof useHistory>;
  selClip?: Clip;
  setSelected: (ids: string[]) => void;
  clock: Clock;
  rtVersion: number;
}) {
  const stage = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setBox({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const s = box.w && box.h ? Math.min((box.w - 16) / frame.w, (box.h - 16) / frame.h) : 0;
  const dw = Math.max(1, Math.floor(frame.w * s));
  const dh = Math.max(1, Math.floor(frame.h * s));
  const now = useClock(clock);
  const p = hist.project;
  const pl = selClip ? placeAll(p).find((x) => x.clip.id === selClip.id) : undefined;
  const isOverlay = !!selClip && selClip.trackId !== mainTrack(p).id && selClip.kind !== "audio";
  const visible = !!pl && now >= pl.start && now < pl.end;
  let sb: Box | null = null;
  if (selClip && isOverlay && visible) {
    if (selClip.kind === "text") sb = textLayout(selClip, frame.w, frame.h).box;
    else {
      const m = mediaOf(p, selClip.mediaId);
      if (m?.width) sb = placement(selClip, false, m.width, m.height, frame.w, frame.h).box;
    }
  }
  void rtVersion;
  const drag = useRef<{ mode: "move" | "size"; x: number; y: number; c: Clip; bw: number } | null>(null);
  const onDown = (e: React.PointerEvent, mode: "move" | "size") => {
    if (!selClip || !sb) return;
    e.stopPropagation();
    drag.current = { mode, x: e.clientX, y: e.clientY, c: selClip, bw: sb.w };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    hist.begin();
  };
  const onMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d || !s) return;
    const dx = (e.clientX - d.x) / s;
    const dy = (e.clientY - d.y) / s;
    const q = hist.get();
    if (d.mode === "move") hist.commit(updateClip(q, d.c.id, { x: Math.max(-0.5, Math.min(1.5, d.c.x + dx / frame.w)), y: Math.max(-0.5, Math.min(1.5, d.c.y + dy / frame.h)) }));
    else {
      const k = Math.max(0.05, (d.bw + dx * 2) / d.bw);
      if (d.c.kind === "text") hist.commit(updateClip(q, d.c.id, { textStyle: { ...(d.c.textStyle ?? DEFAULT_TEXT), size: Math.max(0.01, Math.min(0.5, (d.c.textStyle ?? DEFAULT_TEXT).size * k)) } }));
      else hist.commit(updateClip(q, d.c.id, { scale: Math.max(0.03, Math.min(3, d.c.scale * k)) }));
    }
  };
  const onUp = () => {
    if (!drag.current) return;
    drag.current = null;
    hist.end();
  };
  // Click on the picture selects the top overlay under the pointer.
  const pick = (e: React.PointerEvent) => {
    const eng = engineRef.current;
    if (!eng || !s) return;
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const x = (e.clientX - r.left) / s;
    const y = (e.clientY - r.top) / s;
    const hits = [...eng.boxes.entries()].filter(([, b]) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h).map(([id]) => id);
    const q = hist.get();
    const mainId = mainTrack(q).id;
    // boxes are inserted in draw order: the last one drawn is on top.
    const top = [...hits].reverse().find((id) => q.clips.find((x) => x.id === id)?.trackId !== mainId) ?? hits[hits.length - 1];
    if (top) setSelected([top]);
  };
  const empty = mainClips(p).length === 0 && p.clips.length === 0;
  return (
    <div ref={stage} className="relative grid min-h-0 flex-1 place-items-center overflow-hidden bg-surface-section">
      <div className="relative shadow-card" style={{ width: dw, height: dh }} onPointerDown={pick} dir="ltr">
        <canvas ref={canvasRef} width={frame.w} height={frame.h} className="block h-full w-full bg-black" aria-label={t.preview} role="img" />
        {sb && (
          <div
            className="absolute cursor-move touch-none border-2 border-dashed border-brand-primary"
            style={{ left: sb.x * s, top: sb.y * s, width: sb.w * s, height: sb.h * s }}
            onPointerDown={(e) => onDown(e, "move")}
            onPointerMove={onMove}
            onPointerUp={onUp}
            onPointerCancel={onUp}
          >
            <span
              className="absolute -bottom-1.5 -end-1.5 h-3 w-3 cursor-nwse-resize rounded-sm border-2 border-brand-primary bg-surface-card touch:h-5 touch:w-5"
              onPointerDown={(e) => onDown(e, "size")}
              onPointerMove={onMove}
              onPointerUp={onUp}
            />
          </div>
        )}
      </div>
      {empty && (
        <p className="pointer-events-none absolute inset-x-4 bottom-4 text-center text-xs text-text-tertiary">{t.emptyHint}</p>
      )}
    </div>
  );
}

function ShortcutsDialog({ t, onClose }: { t: Record<string, string>; onClose: () => void }) {
  const rows: [string[], string][] = [
    [["Space"], t.keyPlay],
    [["J", "K", "L"], t.keyJkl],
    [["←", "→"], t.keyFrame],
    [["Shift", "←/→"], t.keySecond],
    [["Home", "End"], t.keyEnds],
    [["S"], t.split],
    [["Del"], t.delete],
    [["Shift", "Del"], t.rippleDelete],
    [[MOD, "D"], t.duplicate],
    [["M"], t.keyMute],
    [["T"], t.addText],
    [["N"], t.snapping],
    [["+", "-"], t.keyZoom],
    [[MOD, "Z"], t.undo],
    [[MOD, "Shift", "Z"], t.redo],
    [[MOD, "A"], t.selectAll],
    [[MOD, "I"], t.importMedia],
    [[MOD, "S"], t.saveProject],
    [[MOD, "E"], t.exportVideo],
    [["F"], t.fullScreen],
    [["Esc"], t.keyEsc],
  ];
  return (
    <Dialog title={t.shortcuts} onClose={onClose} closeLabel={t.close}>
      <dl className="grid grid-cols-[auto_1fr] items-center gap-x-4 gap-y-2 text-sm">
        {rows.map(([keys, label]) => (
          <div key={label + keys.join()} className="contents">
            <dt className="flex flex-wrap gap-1" dir="ltr">
              {keys.map((k) => (
                <Kbd key={k}>{k}</Kbd>
              ))}
            </dt>
            <dd className="text-text-secondary">{label}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-4 text-xs text-text-tertiary">{t.keysHint}</p>
    </Dialog>
  );
}
