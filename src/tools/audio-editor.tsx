"use client";
// Audio editor: a multi-track, Audacity-style editor in the browser. See memory/features/tools-editors.md.

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import {
  ChevronsLeft,
  ChevronsRight,
  Copy,
  Cut,
  Download,
  Maximize2,
  Mic,
  Minimize2,
  MousePointer,
  Move,
  PanelLeft,
  PanelRight,
  Paste,
  Pause,
  Play,
  Redo,
  Repeat,
  Scale,
  Split,
  Square,
  Trash2,
  Undo,
  ZoomIn,
  ZoomOut,
  Maximize,
  Magnet,
} from "./_ed-audio-editor/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { cn } from "@/lib/utils";
import { baseName, download, fmt, type ToolProps, useRecordFiles } from "./kit";
import { audioCtx, fmtTime } from "./_media/audio";
import { samplePcm } from "./_media/sample";
import { convertToWav } from "./_media/encode";
import { cancelFfmpeg } from "./_media/ffmpeg";
import { statusText } from "./_media/ui";
import {
  clipEnd,
  cropTo,
  crossfadeOverlaps,
  emptyProject,
  extract,
  insertSilence,
  moveTrack,
  newTrack,
  paste,
  projectEnd,
  removeRange,
  removeTrack,
  replaceRange,
  splitAt,
  uid,
  updateClip,
  updateTrack,
  type Clip,
  type Project,
  type Sel,
  type Track,
} from "./_ed-audio-editor/model";
import { makeSource, onPeaks, toRate, type Source } from "./_ed-audio-editor/sources";
import { useHistory } from "./_ed-audio-editor/history";
import { Engine, mixdown } from "./_ed-audio-editor/engine";
import { applyEffect, renderTrack, type EffectId, type Params } from "./_ed-audio-editor/dsp";
import { clearSession, loadSources, peekSession, saveSession, type Session } from "./_ed-audio-editor/store";
import { Timeline, type PosStore, type View } from "./_ed-audio-editor/Timeline";
import { MenuBar, Sep, VuMeter, type Menu } from "./_ed-audio-editor/ui";
import { Inspector, ProjectPanel, type Tool } from "./_ed-audio-editor/panels";
import { AboutDialog, ConvertDialog, DropDialog, EmptyState, ExportDialog, RecordDialog, ShortcutsDialog, type DialogState } from "./_ed-audio-editor/dialogs";

const ACCEPT = "audio/*,video/*,.mp3,.wav,.m4a,.aac,.ogg,.oga,.opus,.flac,.weba,.webm,.mp4,.mov,.mkv,.aif,.aiff,.caf,.amr,.wma";
const MIN_SPP = 1 / 32;

class NeedsConverter extends Error {}

async function decodeFile(f: Blob): Promise<AudioBuffer> {
  const data = await f.arrayBuffer();
  try {
    return await audioCtx().decodeAudioData(data);
  } catch {
    throw new NeedsConverter();
  }
}

export default function AudioEditor({ t, c }: ToolProps) {
  const h = useHistory(44100);
  const p = h.project;
  const [preview, setPreview] = useState<Project | null>(null);
  const shown = preview ?? p;
  const [name, setName] = useState(t.untitled);
  const [view, setView] = useState<View>({ spp: 512, x0: 0 });
  const [width, setWidth] = useState(800);
  const widthRef = useRef(800);
  const onWidth = useCallback((w: number) => {
    widthRef.current = w;
    setWidth(w);
  }, []);
  const [sel, setSel] = useState<Sel | null>(null);
  const [selClip, setSelClip] = useState<string | null>(null);
  const [focus, setFocus] = useState<string | null>(null);
  const [snapOn, setSnapOn] = useState(true);
  const [tool, setTool] = useState<"select" | "move">("select");
  const [loop, setLoop] = useState(false);
  const [tall, setTall] = useState(false);
  const [full, setFull] = useState(false);
  const [leftOpen, setLeftOpen] = useState(false);
  const [rightOpen, setRightOpen] = useState(false);
  const [wide, setWide] = useState(true);
  const [active, setActive] = useState<Tool | null>(null);
  const [dialog, setDialog] = useState<DialogState>(null);
  const [busy, setBusy] = useState<{ label: string; progress?: number; cancel?: () => void } | null>(null);
  const [note, setNote] = useState<{ text: string; error?: boolean } | null>(null);
  const [dirty, setDirty] = useState(false);
  const [saved, setSaved] = useState<"idle" | "saved" | "failed">("idle");
  const [restore, setRestore] = useState<Session | null>(null);
  const [hover, setHover] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const [peakTick, setPeakTick] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const openInput = useRef<HTMLInputElement>(null);
  const record = useRecordFiles({ accept: ACCEPT, multiple: true, restore: (fs) => handleFiles(fs) });
  const importInput = useRef<HTMLInputElement>(null);
  const engaged = useRef(false);
  const engineRef = useRef<Engine | null>(null);
  const engine = () => (engineRef.current ??= new Engine());
  const rowH = tall ? 168 : 112;
  const isMac = typeof navigator !== "undefined" && /Mac|iP(hone|ad)/.test(navigator.platform);
  const mod = isMac ? "Cmd" : "Ctrl";
  const end = projectEnd(p);
  const sources = h.sources.current;
  const say = useCallback((text: string, error = false) => setNote({ text, error }), []);

  /* ---------- playhead store ---------- */
  const posVal = useRef(0);
  const subs = useRef(new Set<() => void>());
  const pos = useMemo<PosStore>(
    () => ({
      get: () => posVal.current,
      sub: (f) => {
        subs.current.add(f);
        return () => void subs.current.delete(f);
      },
    }),
    [],
  );
  const setPos = useCallback((f: number) => {
    posVal.current = Math.max(0, Math.round(f));
    subs.current.forEach((x) => x());
  }, []);

  // layout: panels inline on wide screens, drawers on narrow ones
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1024px)");
    const upd = () => setWide(mq.matches);
    upd();
    setRightOpen(window.innerWidth >= 1280);
    mq.addEventListener("change", upd);
    return () => mq.removeEventListener("change", upd);
  }, []);

  // waveform peaks arrive progressively; redraw at most ~8 times a second
  useEffect(() => {
    let tm = 0;
    return onPeaks(() => {
      if (tm) return;
      tm = window.setTimeout(() => {
        tm = 0;
        setPeakTick((n) => n + 1);
      }, 120);
    });
  }, []);

  /* ---------- history wrappers ---------- */
  const commit = useCallback(
    (q: Project, label: string) => {
      if (q === p) return;
      h.commit(q, label);
      setDirty(true);
    },
    [h, p],
  );
  const undo = () => {
    if (!h.past.length) return;
    say(fmt(t.undid, { what: h.cur.label }));
    h.undo();
    setDirty(true);
  };
  const redo = () => {
    if (!h.future.length) return;
    say(fmt(t.redid, { what: h.future[0].label }));
    h.redo();
    setDirty(true);
  };
  // keep selection/focus pointing at things that exist
  useEffect(() => {
    if (selClip && !p.clips.some((x) => x.id === selClip)) setSelClip(null);
    if (focus && !p.tracks.some((x) => x.id === focus)) setFocus(p.tracks[0]?.id ?? null);
    if (!focus && p.tracks.length) setFocus(p.tracks[0].id);
    if (sel && sel.tracks.some((id) => !p.tracks.some((x) => x.id === id))) {
      const tr = sel.tracks.filter((id) => p.tracks.some((x) => x.id === id));
      setSel(tr.length ? { ...sel, tracks: tr } : null);
    }
  }, [p]); // eslint-disable-line react-hooks/exhaustive-deps

  const clipObj = p.clips.find((x) => x.id === selClip) ?? null;
  const trackIds = p.tracks.map((x) => x.id);
  const hasSel = !!sel && sel.b > sel.a;
  /** Tracks an edit applies to. */
  const targets = () => (sel?.tracks.length ? sel.tracks : clipObj ? [clipObj.track] : focus ? [focus] : trackIds);
  /** Range an effect applies to: the selection, else the selected clip, else everything. */
  const range = (): Sel | null => (hasSel ? sel : clipObj ? { a: clipObj.start, b: clipEnd(clipObj), tracks: [clipObj.track] } : end ? { a: 0, b: end, tracks: trackIds } : null);

  /* ---------- view ---------- */
  const clampSpp = useCallback((s: number) => Math.min(Math.max(MIN_SPP, s), Math.max(4096, ((Math.max(end, p.rate * 10) / Math.max(200, width)) * 4))), [end, p.rate, width]);
  const zoomAt = useCallback(
    (factor: number, px: number) =>
      setView((v) => {
        const spp = clampSpp(v.spp * factor);
        const f = v.x0 + px * v.spp;
        return { spp, x0: Math.max(0, f - px * spp) };
      }),
    [clampSpp],
  );
  const zoomCenter = (factor: number) => {
    const ph = (pos.get() - view.x0) / view.spp;
    zoomAt(factor, ph >= 0 && ph <= width ? ph : width / 2);
  };
  const fit = useCallback(
    (len?: number) => {
      const L = Math.max(len ?? end, p.rate);
      setView({ spp: Math.max(MIN_SPP, L / Math.max(100, width * 0.97)), x0: 0 });
    },
    [end, p.rate, width],
  );
  // Fit the view once the timeline has measured its width (it mounts only after the first load).
  const fitTo = useRef<number | null>(null);
  useEffect(() => {
    if (fitTo.current == null || !p.tracks.length) return;
    setView({ spp: Math.max(MIN_SPP, fitTo.current / Math.max(100, widthRef.current * 0.97)), x0: 0 });
    fitTo.current = null;
  }, [width, p]);
  const zoomSel = () => {
    if (!hasSel) return;
    const L = sel!.b - sel!.a;
    const spp = clampSpp(L / (width * 0.9));
    setView({ spp, x0: Math.max(0, sel!.a - (width * 0.05) * spp) });
  };

  /* ---------- playback ---------- */
  const playFrom = useRef<{ from: number; to: number; loop: [number, number] | null; back: number } | null>(null);
  const startPlay = useCallback(
    (from: number, to: number, lp: [number, number] | null, back: number) => {
      if (to <= from) return;
      const e = engine();
      e.onEnd = () => {
        setPlaying(false);
        setPos(playFrom.current?.back ?? 0);
      };
      e.play(p, sources, from, to, lp);
      playFrom.current = { from, to, loop: lp, back };
      setPlaying(true);
    },
    [p, sources, setPos],
  );
  const stopPlay = useCallback(() => {
    engineRef.current?.stop();
    setPlaying(false);
  }, []);
  const togglePlay = () => {
    if (playing) {
      const f = engine().position();
      stopPlay();
      setPos(f);
      return;
    }
    if (!end) return;
    if (hasSel) startPlay(sel!.a, sel!.b, loop ? [sel!.a, sel!.b] : null, sel!.a);
    else {
      const from = pos.get() >= end - 10 ? 0 : pos.get();
      startPlay(from, end, loop ? [0, end] : null, from);
    }
  };
  const stopAndReturn = () => {
    stopPlay();
    if (playFrom.current) setPos(playFrom.current.back);
  };
  const seek = (f: number) => {
    setPos(f);
    if (playing && engine().mode === "project") {
      const lp = playFrom.current?.loop ?? null;
      startPlay(f, lp ? Math.max(f + 1, lp[1]) : end, lp, f);
    }
  };
  // follow the playhead
  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    const tick = () => {
      const e = engine();
      if (e.mode === "project") {
        const f = e.position();
        setPos(f);
        setView((v) => {
          const x = (f - v.x0) / v.spp;
          return x > width * 0.96 || x < 0 ? { ...v, x0: Math.max(0, f - width * 0.04 * v.spp) } : v;
        });
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, width, setPos]);
  // restart on edits while playing; apply mixer changes live
  const lastClips = useRef(p.clips);
  useEffect(() => {
    const e = engineRef.current;
    if (playing && e?.mode === "project") {
      if (p.clips !== lastClips.current) {
        const f = e.position();
        const lp = playFrom.current?.loop ?? null;
        startPlay(f, lp ? lp[1] : Math.max(f + 1, projectEnd(p)), lp, playFrom.current?.back ?? f);
      } else e.updateMix(p);
    }
    lastClips.current = p.clips;
  }, [p]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => engineRef.current?.setLoop(loop && playFrom.current ? (playFrom.current.loop ?? (hasSel ? [sel!.a, sel!.b] : [0, end])) : null), [loop]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => engineRef.current?.stop(), []);
  const readLevels = useCallback(() => engineRef.current?.levels() ?? ([0, 0] as [number, number]), []);

  /* ---------- open / import ---------- */
  const addBuffers = useCallback(
    async (items: { name: string; buf: AudioBuffer }[], mode: "replace" | "add", at = 0) => {
      if (!items.length) return;
      const replace = mode === "replace" || !p.tracks.length;
      const rate = replace ? items[0].buf.sampleRate : p.rate;
      let q = replace ? emptyProject(rate) : p;
      const made: Source[] = [];
      for (const it of items) {
        const data = await toRate(it.buf, rate);
        const s = makeSource(uid("s"), it.name, data);
        made.push(s);
        h.addSource(s);
        const tr = newTrack(baseName(it.name) || fmt(t.trackN, { n: q.tracks.length + 1 }));
        const clip: Clip = { id: uid("c"), src: s.id, track: tr.id, name: baseName(it.name) || it.name, start: at, offset: 0, dur: s.len, gain: 0, fadeIn: 0, fadeOut: 0 };
        q = { ...q, tracks: [...q.tracks, tr], clips: [...q.clips, clip] };
      }
      if (replace) {
        stopPlay();
        h.reset(q, t.hOpen);
        setName(baseName(items[0].name) || t.untitled);
        setSel(null);
        setSelClip(null);
        setFocus(q.tracks[0]?.id ?? null);
        setPos(0);
        setDirty(false);
        fitTo.current = Math.max(...made.map((s) => s.len), rate);
      } else {
        commit(q, items.length > 1 ? fmt(t.hImportN, { n: items.length }) : t.hImport);
        setFocus(q.tracks[q.tracks.length - 1].id);
      }
      say(items.length > 1 ? fmt(t.openedN, { n: items.length }) : fmt(t.opened, { name: items[0].name }));
    },
    [p, h, commit, stopPlay, setPos, width, say, t],
  );

  const loadFiles = useCallback(
    async (files: File[], mode: "replace" | "add") => {
      const ok: { name: string; buf: AudioBuffer }[] = [];
      const failed: File[] = [];
      for (const f of files) {
        setBusy({ label: fmt(t.opening, { name: f.name }) });
        try {
          ok.push({ name: f.name, buf: await decodeFile(f) });
        } catch (e) {
          if (e instanceof NeedsConverter) failed.push(f);
          else say(fmt(t.openFailed, { name: f.name }), true);
        }
      }
      setBusy(null);
      await addBuffers(ok, ok.length && mode === "replace" ? "replace" : mode === "replace" && !ok.length ? "replace" : mode);
      if (failed.length) setDialog({ k: "convert", files: failed, mode: ok.length ? "add" : mode });
    },
    [addBuffers, say, t],
  );

  const convertFiles = async (files: File[], mode: "replace" | "add") => {
    setDialog(null);
    const ok: { name: string; buf: AudioBuffer }[] = [];
    let cancelled = false;
    for (const f of files) {
      setBusy({
        label: fmt(t.converting, { name: f.name }),
        cancel: () => {
          cancelled = true;
          cancelFfmpeg();
        },
      });
      try {
        const wav = await convertToWav(f, f.name, (s) => setBusy((b) => b && { ...b, label: `${f.name}: ${statusText(t, s)}`, progress: s.progress }));
        ok.push({ name: f.name, buf: await decodeFile(wav) });
      } catch {
        if (cancelled) break;
        say(fmt(t.convertFailed, { name: f.name }), true);
      }
    }
    setBusy(null);
    await addBuffers(ok, mode);
  };

  /** Files dropped or picked: open directly into an empty project, otherwise ask. */
  const handleFiles = useCallback(
    (files: File[], mode?: "replace" | "add") => {
      const list = files.filter((f) => /^(audio|video)\//.test(f.type) || /\.(mp3|wav|m4a|aac|ogg|oga|opus|flac|weba|webm|mp4|mov|mkv|aiff?|caf|amr|wma)$/i.test(f.name));
      if (!list.length) return say(t.notAudio, true);
      if (mode) return void loadFiles(list, mode);
      if (!p.clips.length) return void loadFiles(list, "replace");
      setDialog({ k: "drop", files: list });
    },
    [p.clips.length, loadFiles, say, t],
  );

  const openSample = async () => {
    const pcm = samplePcm(audioCtx().sampleRate);
    const s = makeSource(uid("s"), t.sampleName, pcm);
    h.addSource(s);
    const tr1 = newTrack(t.sampleName);
    // A second track with the same music split into two clips, to show clips, moves and crossfades.
    const tr2 = newTrack(t.sampleEcho);
    const half = Math.round(s.len / 2);
    const clips: Clip[] = [
      { id: uid("c"), src: s.id, track: tr1.id, name: t.sampleName, start: 0, offset: 0, dur: s.len, gain: 0, fadeIn: 0, fadeOut: Math.round(pcm.rate * 0.5) },
      { id: uid("c"), src: s.id, track: tr2.id, name: t.sampleEcho, start: Math.round(pcm.rate * 0.25), offset: 0, dur: half, gain: -9, fadeIn: 0, fadeOut: 0 },
    ];
    const q: Project = { rate: pcm.rate, tracks: [tr1, { ...tr2, pan: 0.4, vol: -3 }], clips, markers: [{ id: uid("m"), at: Math.round(pcm.rate * 4.4), label: t.samplePause }] };
    stopPlay();
    h.reset(q, t.hOpen);
    setName(t.sampleName);
    setSel(null);
    setSelClip(null);
    setFocus(tr1.id);
    setPos(0);
    setDirty(false);
    fitTo.current = s.len;
  };

  const newProject = (force = false) => {
    if (!force && dirty) return setDialog({ k: "confirmNew" });
    stopPlay();
    h.reset(emptyProject(p.rate), t.hNew);
    setName(t.untitled);
    setSel(null);
    setSelClip(null);
    setPos(0);
    setDirty(false);
    setDialog(null);
    void clearSession();
    setSaved("idle");
  };
  const newBlank = () => {
    const rate = audioCtx().sampleRate;
    const tr = newTrack(fmt(t.trackN, { n: 1 }));
    stopPlay();
    h.reset({ ...emptyProject(rate), tracks: [tr] }, t.hNew);
    setName(t.untitled);
    setFocus(tr.id);
    setPos(0);
    fitTo.current = rate * 30;
  };

  /* ---------- edits ---------- */
  const need = (ok: boolean, msg: string) => {
    if (!ok) say(msg, true);
    return ok;
  };
  const copy = () => {
    if (hasSel) h.board.current = extract(p, sel!.tracks, sel!.a, sel!.b);
    else if (clipObj) h.board.current = extract(p, [clipObj.track], clipObj.start, clipEnd(clipObj));
    else return say(t.selectFirst, true);
    say(t.copied);
  };
  const del = (label = t.hDelete) => {
    if (hasSel) {
      commit(removeRange(p, sel!.tracks, sel!.a, sel!.b, true), label);
      setSel({ ...sel!, b: sel!.a });
      setPos(sel!.a);
    } else if (clipObj) {
      commit({ ...p, clips: p.clips.filter((x) => x.id !== clipObj.id) }, t.hDeleteClip);
      setSelClip(null);
    } else say(t.selectFirst, true);
  };
  const cut = () => {
    if (!hasSel && !clipObj) return say(t.selectFirst, true);
    copy();
    del(t.hCut);
  };
  const doPaste = () => {
    const b = h.board.current;
    if (!need(!!b, t.clipboardEmpty)) return;
    let q = p;
    let at = pos.get();
    if (hasSel) {
      q = removeRange(q, sel!.tracks, sel!.a, sel!.b, true);
      at = sel!.a;
    }
    const first = sel?.tracks[0] ?? focus ?? p.tracks[0]?.id ?? null;
    const r = paste(q, b!, first, at, true, (n) => fmt(t.trackN, { n }));
    commit(r.p, t.hPaste);
    setSel({ a: at, b: at + b!.len, tracks: r.tracks });
  };
  const silence = () => {
    if (!need(hasSel, t.selectRange)) return;
    commit(removeRange(p, sel!.tracks, sel!.a, sel!.b, false), t.hSilence);
  };
  const crop = () => {
    if (!need(hasSel, t.selectRange)) return;
    commit(cropTo(p, sel!.tracks, sel!.a, sel!.b), t.hCrop);
  };
  const split = () => {
    const tr = targets();
    let q = p;
    if (hasSel) q = splitAt(splitAt(q, tr, sel!.a), tr, sel!.b);
    else q = splitAt(q, tr, pos.get());
    if (q === p) return say(t.nothingToSplit, true);
    commit(q, t.hSplit);
  };
  const duplicate = () => {
    if (hasSel) {
      const b = extract(p, sel!.tracks, sel!.a, sel!.b);
      const shifted = { ...b, tracks: b.tracks.map((l) => l.map((x) => ({ ...x, start: x.start }))) };
      const r = paste(p, shifted, null, sel!.a, false, (n) => fmt(t.trackN, { n }));
      commit(r.p, t.hDuplicate);
      setSel({ ...sel!, tracks: r.tracks });
    } else if (clipObj) {
      const n: Clip = { ...clipObj, id: uid("c"), start: clipEnd(clipObj) };
      commit({ ...p, clips: [...p.clips, n] }, t.hDuplicate);
      setSelClip(n.id);
    } else say(t.selectFirst, true);
  };
  const crossfade = () => {
    const r = crossfadeOverlaps(p, targets());
    if (!r.count) return say(t.noOverlaps, true);
    commit(r.p, t.hCrossfade);
    say(fmt(t.crossfaded, { n: r.count }));
  };
  const selectAll = () => {
    if (!end) return;
    setSel({ a: 0, b: end, tracks: trackIds });
  };
  const addTrack = () => {
    const tr = newTrack(fmt(t.trackN, { n: p.tracks.length + 1 }));
    commit({ ...p, tracks: [...p.tracks, tr] }, t.hAddTrack);
    setFocus(tr.id);
  };
  // Fader drags change the current snapshot live; the commit at the end makes one undo step from the pre-drag state.
  const preDrag = useRef<Project | null>(null);
  const onTrack = (id: string, patch: Partial<Track>, isCommit: boolean) => {
    const q = updateTrack(p, id, patch);
    if (!isCommit) {
      preDrag.current ??= p;
      h.replace(q);
      engineRef.current?.updateMix(q);
      return;
    }
    const base = preDrag.current ?? p;
    preDrag.current = null;
    const before = base.tracks.find((x) => x.id === id);
    const changed = before && (Object.keys(patch) as (keyof Track)[]).some((k) => before[k] !== patch[k]);
    if (!changed) {
      if (base !== p) h.replace(base);
      return;
    }
    h.commit(q, t.hTrack, base !== p ? base : undefined);
    setDirty(true);
  };
  const onTrackAction = (id: string, a: "up" | "down" | "delete") => {
    if (a === "delete") commit(removeTrack(p, id), t.hDeleteTrack);
    else commit(moveTrack(p, id, a === "up" ? -1 : 1), t.hMoveTrack);
  };
  const addMarker = () => {
    const at = pos.get();
    commit({ ...p, markers: [...p.markers, { id: uid("m"), at, label: fmt(t.markerN, { n: p.markers.length + 1 }) }].sort((x, y) => x.at - y.at) }, t.hMarker);
  };
  const exportLabels = () => {
    if (!p.markers.length) return say(t.noMarkers, true);
    const txt = p.markers.map((m) => `${(m.at / p.rate).toFixed(6)}\t${(m.at / p.rate).toFixed(6)}\t${m.label}`).join("\n") + "\n";
    download(txt, `${name}-labels.txt`);
  };
  const mixToTrack = async () => {
    if (!end) return;
    setBusy({ label: t.mixing });
    try {
      const pcm = await mixdown(p, sources, 0, end, p.rate, 2);
      const s = makeSource(uid("s"), t.mixName, pcm);
      h.addSource(s);
      const tr = newTrack(t.mixName);
      commit({ ...p, tracks: [...p.tracks, tr], clips: [...p.clips, { id: uid("c"), src: s.id, track: tr.id, name: t.mixName, start: 0, offset: 0, dur: s.len, gain: 0, fadeIn: 0, fadeOut: 0 }] }, t.hMix);
    } catch {
      say(t.effectFailed, true);
    }
    setBusy(null);
  };

  /* ---------- effects ---------- */
  const runTool = async (tl: Tool, prm: Params) => {
    if (tl === "insertSilence") {
      const len = Math.round(Number(prm.seconds) * p.rate);
      if (len <= 0) return;
      const at = hasSel ? sel!.a : pos.get();
      commit(insertSilence(p, targets(), at, len), t.hInsertSilence);
      setSel({ a: at, b: at + len, tracks: targets() });
      return;
    }
    const r = range();
    if (!r || r.b <= r.a) return say(t.selectFirst, true);
    const id = tl as EffectId;
    setBusy({ label: fmt(t.applying, { name: t["fx_" + id] }), progress: 0 });
    try {
      let q = p;
      let newLen = r.b - r.a;
      for (const tr of r.tracks) {
        const over = p.clips.filter((x) => x.track === tr && x.start < r.b && clipEnd(x) > r.a);
        if (!over.length) continue;
        const pcm = renderTrack(p, sources, tr, r.a, r.b);
        const out = await applyEffect(id, pcm, prm, (f) => setBusy((b) => b && { ...b, progress: f }));
        const s = makeSource(uid("s"), over[0].name, out);
        h.addSource(s);
        newLen = s.len;
        q = replaceRange(q, tr, r.a, r.b, s.id, s.len, over[0].name);
      }
      commit(q, t["fx_" + id]);
      if (hasSel) setSel({ ...sel!, b: sel!.a + newLen });
      setSelClip(null);
      say(fmt(t.applied, { name: t["fx_" + id] }));
    } catch {
      say(t.effectFailed, true);
    }
    setBusy(null);
  };
  const previewTool = async (tl: Tool, prm: Params) => {
    if (tl === "insertSilence") return;
    const r = range();
    if (!r || r.b <= r.a) return say(t.selectFirst, true);
    const tr = r.tracks.find((id) => p.clips.some((x) => x.track === id && x.start < r.b && clipEnd(x) > r.a));
    if (!tr) return;
    const b = Math.min(r.b, r.a + p.rate * 8);
    const pcm = renderTrack(p, sources, tr, r.a, b);
    const out = await applyEffect(tl as EffectId, pcm, prm);
    stopPlay();
    const e = engine();
    e.onEnd = () => setPlaying(false);
    e.preview(out);
    setPlaying(true);
  };

  /* ---------- recovery copy ---------- */
  useEffect(() => {
    peekSession().then((s) => s && setRestore(s));
  }, []);
  useEffect(() => {
    if (!dirty || !p.clips.length) return;
    const tm = window.setTimeout(() => {
      saveSession(name, p, sources).then((ok) => setSaved(ok ? "saved" : "failed"));
    }, 1500);
    return () => clearTimeout(tm);
  }, [p, name, dirty, sources]);
  const doRestore = async () => {
    const s = restore;
    setRestore(null);
    if (!s) return;
    setBusy({ label: t.restoring });
    try {
      const data = await loadSources(s);
      for (const [id, v] of data) h.addSource(makeSource(id, v.name, { ch: v.ch, rate: v.rate }));
      const q = { ...s.project, clips: s.project.clips.filter((x) => data.has(x.src)) };
      h.reset(q, t.hRestore);
      setName(s.name);
      setDirty(true);
      setFocus(q.tracks[0]?.id ?? null);
      fitTo.current = Math.max(projectEnd(q), q.rate);
      say(t.restored);
    } catch {
      say(t.restoreFailed, true);
    }
    setBusy(null);
  };
  useEffect(() => {
    if (!dirty) return;
    const f = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", f);
    return () => window.removeEventListener("beforeunload", f);
  }, [dirty]);

  /* ---------- full screen ---------- */
  useEffect(() => {
    if (!full) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [full]);

  /* ---------- keyboard ---------- */
  const keys = useRef<(e: KeyboardEvent) => void>(() => {});
  keys.current = (e: KeyboardEvent) => {
    if (dialog || e.defaultPrevented) return;
    if (!engaged.current && !full) return;
    const el = e.target as HTMLElement;
    if (el.closest("input, textarea, select, [contenteditable=true], [role=slider], [role=menu]")) return;
    const k = e.key.toLowerCase();
    const m = e.ctrlKey || e.metaKey;
    const run = (f: () => void) => {
      e.preventDefault();
      f();
    };
    if (k === " ") return run(() => (el.tagName === "BUTTON" && el.blur(), togglePlay()));
    if (m && k === "z") return run(e.shiftKey ? redo : undo);
    if (m && k === "y") return run(redo);
    if (m && k === "x") return run(cut);
    if (m && k === "c") return run(copy);
    if (m && k === "v") return run(doPaste);
    if (m && k === "a") return run(selectAll);
    if (m && k === "d") return run(duplicate);
    if (m && k === "l") return run(silence);
    if (m && k === "t") return run(crop);
    if (m && k === "e") return run(() => setDialog({ k: "export" }));
    if (m && k === "o") return run(() => (e.shiftKey ? importInput : openInput).current?.click());
    if (m) return;
    if (k === "delete" || k === "backspace") return run(() => del());
    if (k === "home") return run(() => seek(0));
    if (k === "end") return run(() => seek(end));
    if (k === "arrowleft" || k === "arrowright") return run(() => seek(Math.max(0, pos.get() + (k === "arrowleft" ? -1 : 1) * p.rate * (e.shiftKey ? 0.1 : 1))));
    if (k === "s") return run(split);
    if (k === "m") return run(addMarker);
    if (k === "l") return run(() => setLoop((x) => !x));
    if (k === "r") return run(() => setDialog({ k: "record" }));
    if (k === "=" || k === "+") return run(() => zoomCenter(0.5));
    if (k === "-" || k === "_") return run(() => zoomCenter(2));
    if (k === "f") return run(() => fit());
    if (k === "e") return run(zoomSel);
    if (k === "escape") {
      if (full) return run(() => setFull(false));
      if (sel || selClip) return run(() => (setSel(null), setSelClip(null)));
    }
  };
  useEffect(() => {
    const down = (e: KeyboardEvent) => keys.current(e);
    const up = (e: KeyboardEvent) => {
      if (e.key === " " && (engaged.current || full) && !(e.target as HTMLElement).closest("input, textarea, [contenteditable=true]")) e.preventDefault();
    };
    const ptr = (e: PointerEvent) => {
      const t = e.target as Node;
      engaged.current = !!root.current?.contains(t) || !!(t as HTMLElement).closest?.("[role=dialog],[role=menu]");
    };
    document.addEventListener("keydown", down);
    document.addEventListener("keyup", up);
    document.addEventListener("pointerdown", ptr, true);
    return () => {
      document.removeEventListener("keydown", down);
      document.removeEventListener("keyup", up);
      document.removeEventListener("pointerdown", ptr, true);
    };
  }, [full]);

  /* ---------- menus ---------- */
  const has = p.tracks.length > 0;
  const menus: Menu[] = [
    {
      id: "file",
      label: t.mFile,
      items: [
        { label: t.newProject, onSelect: () => newProject() },
        { label: t.newBlank, onSelect: newBlank },
        { label: t.open, kbd: `${mod}+O`, onSelect: () => openInput.current?.click() },
        { label: t.importTracks, kbd: `${mod}+Shift+O`, onSelect: () => importInput.current?.click() },
        { label: t.record, kbd: "R", onSelect: () => setDialog({ k: "record" }) },
        { label: t.trySample, onSelect: openSample },
        "sep",
        { label: t.export, kbd: `${mod}+E`, onSelect: () => setDialog({ k: "export" }), disabled: !end },
        { label: t.exportSel, onSelect: () => setDialog({ k: "export", selection: true }), disabled: !hasSel },
        { label: t.exportLabels, onSelect: exportLabels, disabled: !p.markers.length },
        "sep",
        { label: t.discardRecovery, onSelect: () => (clearSession(), setSaved("idle"), say(t.recoveryDiscarded)) },
      ],
    },
    {
      id: "edit",
      label: t.mEdit,
      items: [
        { label: h.past.length ? fmt(t.undoWhat, { what: h.cur.label }) : t.undo, kbd: `${mod}+Z`, onSelect: undo, disabled: !h.past.length },
        { label: h.future.length ? fmt(t.redoWhat, { what: h.future[0].label }) : t.redo, kbd: `${mod}+Shift+Z`, onSelect: redo, disabled: !h.future.length },
        "sep",
        { label: t.cut, kbd: `${mod}+X`, onSelect: cut, disabled: !hasSel && !clipObj },
        { label: t.copy, kbd: `${mod}+C`, onSelect: copy, disabled: !hasSel && !clipObj },
        { label: t.paste, kbd: `${mod}+V`, onSelect: doPaste, disabled: !h.board.current },
        { label: t.delete, kbd: "Del", onSelect: () => del(), disabled: !hasSel && !clipObj },
        "sep",
        { label: t.silence, kbd: `${mod}+L`, onSelect: silence, disabled: !hasSel },
        { label: t.crop, kbd: `${mod}+T`, onSelect: crop, disabled: !hasSel },
        { label: t.insertSilence, onSelect: () => openTool("insertSilence"), disabled: !has },
        { label: t.split, kbd: "S", onSelect: split, disabled: !has },
        { label: t.duplicate, kbd: `${mod}+D`, onSelect: duplicate, disabled: !hasSel && !clipObj },
        { label: t.crossfade, onSelect: crossfade, disabled: !has },
        "sep",
        { label: t.selectAll, kbd: `${mod}+A`, onSelect: selectAll, disabled: !end },
        { label: t.selectNone, kbd: "Esc", onSelect: () => (setSel(null), setSelClip(null)) },
        { label: t.addMarker, kbd: "M", onSelect: addMarker, disabled: !has },
      ],
    },
    {
      id: "view",
      label: t.mView,
      items: [
        { label: t.zoomIn, kbd: "+", onSelect: () => zoomCenter(0.5) },
        { label: t.zoomOut, kbd: "-", onSelect: () => zoomCenter(2) },
        { label: t.zoomFit, kbd: "F", onSelect: () => fit() },
        { label: t.zoomSel, kbd: "E", onSelect: zoomSel, disabled: !hasSel },
        "sep",
        { label: t.tallTracks, checked: tall, onSelect: () => setTall((x) => !x) },
        { label: t.snap, checked: snapOn, onSelect: () => setSnapOn((x) => !x) },
        { label: t.loop, kbd: "L", checked: loop, onSelect: () => setLoop((x) => !x) },
        "sep",
        { label: t.projectPanel, checked: leftOpen, onSelect: () => setLeftOpen((x) => !x) },
        { label: t.propsPanel, checked: rightOpen, onSelect: () => setRightOpen((x) => !x) },
        { label: full ? t.exitFull : t.fullScreen, onSelect: () => setFull((x) => !x) },
      ],
    },
    {
      id: "tracks",
      label: t.mTracks,
      items: [
        { label: t.addTrack, onSelect: addTrack },
        { label: t.mixToTrack, onSelect: mixToTrack, disabled: !end },
        "sep",
        { label: t.moveTrackUp, onSelect: () => focus && onTrackAction(focus, "up"), disabled: !focus || p.tracks[0]?.id === focus },
        { label: t.moveTrackDown, onSelect: () => focus && onTrackAction(focus, "down"), disabled: !focus || p.tracks[p.tracks.length - 1]?.id === focus },
        { label: t.deleteTrack, onSelect: () => focus && onTrackAction(focus, "delete"), disabled: !focus },
      ],
    },
    {
      id: "effect",
      label: t.mEffect,
      items: (["fadeIn", "fadeOut", "gain", "normalize", "compressor", "eq", "gate", "echo", "speed", "pitch", "reverse", "invert", "dc"] as EffectId[]).map((id) => ({
        label: t["fx_" + id],
        onSelect: () => openTool(id),
        disabled: !end,
      })),
    },
    {
      id: "help",
      label: t.mHelp,
      items: [
        { label: t.shortcuts, onSelect: () => setDialog({ k: "shortcuts" }) },
        { label: t.about, onSelect: () => setDialog({ k: "about" }) },
      ],
    },
  ];
  function openTool(tl: Tool) {
    setActive(tl);
    setRightOpen(true);
  }

  /* ---------- render ---------- */
  const panelClass = (side: "start" | "end") =>
    wide
      ? cn("flex min-h-0 shrink-0 flex-col border-border bg-surface-card", side === "start" ? "w-64 border-e" : "w-72 border-s")
      : cn("absolute inset-y-0 z-30 flex w-[min(20rem,88%)] flex-col border-border bg-surface-card shadow-elevated", side === "start" ? "start-0 border-e" : "end-0 border-s");

  return (
    <div
      ref={root}
      className={cn(
        "flex flex-col overflow-hidden text-text-primary",
        full ? "fixed inset-0 z-50 bg-surface-page" : "relative h-[min(80vh,900px)] min-h-[540px] rounded-2xl border border-border bg-surface-card shadow-card",
      )}
      onDragOver={(e) => {
        if ([...e.dataTransfer.types].includes("Files")) e.preventDefault();
      }}
      onDrop={(e) => {
        if (e.defaultPrevented || !e.dataTransfer.files.length) return;
        e.preventDefault();
        handleFiles(record(e.dataTransfer.files));
      }}
    >
      <input ref={openInput} type="file" accept={ACCEPT} multiple hidden onChange={(e) => (handleFiles(record(e.target.files)), (e.target.value = ""))} />
      <input ref={importInput} type="file" accept={ACCEPT} multiple hidden onChange={(e) => (handleFiles(record(e.target.files), "add"), (e.target.value = ""))} />

      {/* menu bar */}
      <div className="flex shrink-0 items-center gap-2 border-b border-border bg-surface-card px-2 py-1">
        <div className="min-w-0 flex-1 overflow-x-auto [scrollbar-width:none]">
          <MenuBar menus={menus} label={t.menu} />
        </div>
        <span className="hidden max-w-48 truncate text-sm font-medium text-text-secondary md:block" dir="auto" title={name}>
          {name}
          {dirty && <span className="text-brand-primary"> *</span>}
        </span>
        <Button size="sm" variant="primary" className="shrink-0 gap-1.5" disabled={!end} onClick={() => setDialog({ k: "export" })}>
          <Download size={14} aria-hidden="true" />
          <span className="hidden sm:inline">{t.export}</span>
        </Button>
        <IconButton label={full ? t.exitFull : t.fullScreen} size="sm" onClick={() => setFull((x) => !x)}>
          {full ? <Minimize2 /> : <Maximize2 />}
        </IconButton>
      </div>

      {/* toolbar */}
      <div className="flex shrink-0 items-center gap-1 overflow-x-auto border-b border-border bg-surface-card px-2 py-1 [scrollbar-width:thin]" role="toolbar" aria-label={t.toolbar}>
        <IconButton label={`${t.toStart} (Home)`} size="sm" onClick={() => seek(0)} disabled={!has}>
          <ChevronsLeft />
        </IconButton>
        <IconButton label={`${playing ? t.pause : t.play} (Space)`} size="sm" variant="secondary" onClick={togglePlay} disabled={!end && !playing}>
          {playing ? <Pause /> : <Play />}
        </IconButton>
        <IconButton label={t.stop} size="sm" onClick={stopAndReturn} disabled={!playing}>
          <Square />
        </IconButton>
        <IconButton label={`${t.toEnd} (End)`} size="sm" onClick={() => seek(end)} disabled={!has}>
          <ChevronsRight />
        </IconButton>
        <IconButton label={`${t.record} (R)`} size="sm" onClick={() => setDialog({ k: "record" })}>
          <Mic className="text-semantic-error" />
        </IconButton>
        <IconButton label={`${t.loop} (L)`} size="sm" active={loop} onClick={() => setLoop((x) => !x)}>
          <Repeat />
        </IconButton>
        <TimeReadout pos={pos} rate={p.rate} label={t.position} />
        <VuMeter read={readLevels} label={t.levels} />
        <Sep />
        <IconButton label={`${t.undo} (${mod}+Z)`} size="sm" onClick={undo} disabled={!h.past.length}>
          <Undo />
        </IconButton>
        <IconButton label={`${t.redo} (${mod}+Shift+Z)`} size="sm" onClick={redo} disabled={!h.future.length}>
          <Redo />
        </IconButton>
        <Sep />
        <IconButton label={`${t.cut} (${mod}+X)`} size="sm" onClick={cut} disabled={!hasSel && !clipObj}>
          <Cut />
        </IconButton>
        <IconButton label={`${t.copy} (${mod}+C)`} size="sm" onClick={copy} disabled={!hasSel && !clipObj}>
          <Copy />
        </IconButton>
        <IconButton label={`${t.paste} (${mod}+V)`} size="sm" onClick={doPaste} disabled={!h.board.current}>
          <Paste />
        </IconButton>
        <IconButton label={`${t.delete} (Del)`} size="sm" onClick={() => del()} disabled={!hasSel && !clipObj}>
          <Trash2 />
        </IconButton>
        <IconButton label={`${t.split} (S)`} size="sm" onClick={split} disabled={!has}>
          <Split />
        </IconButton>
        <IconButton label={`${t.crop} (${mod}+T)`} size="sm" onClick={crop} disabled={!hasSel}>
          <Scale />
        </IconButton>
        <Sep />
        <IconButton label={t.toolSelect} size="sm" active={tool === "select"} onClick={() => setTool("select")}>
          <MousePointer />
        </IconButton>
        <IconButton label={t.toolMove} size="sm" active={tool === "move"} onClick={() => setTool("move")}>
          <Move />
        </IconButton>
        <IconButton label={t.snap} size="sm" active={snapOn} onClick={() => setSnapOn((x) => !x)}>
          <Magnet />
        </IconButton>
        <Sep />
        <IconButton label={`${t.zoomOut} (-)`} size="sm" onClick={() => zoomCenter(2)} disabled={!has}>
          <ZoomOut />
        </IconButton>
        <IconButton label={`${t.zoomIn} (+)`} size="sm" onClick={() => zoomCenter(0.5)} disabled={!has}>
          <ZoomIn />
        </IconButton>
        <IconButton label={`${t.zoomFit} (F)`} size="sm" onClick={() => fit()} disabled={!has}>
          <Maximize />
        </IconButton>
        <span className="flex-1" />
        <IconButton label={t.projectPanel} size="sm" active={leftOpen} onClick={() => setLeftOpen((x) => !x)}>
          <PanelLeft />
        </IconButton>
        <IconButton label={t.propsPanel} size="sm" active={rightOpen} onClick={() => setRightOpen((x) => !x)}>
          <PanelRight />
        </IconButton>
        <span className="sr-only" aria-live="polite">
          {active ? t["fx_" + active] : ""}
        </span>
      </div>

      {/* body */}
      <div className="relative flex min-h-0 flex-1">
        {leftOpen && (
          <aside className={panelClass("start")} aria-label={t.projectPanel}>
            <ProjectPanel
              t={t}
              c={c}
              p={p}
              sources={sources}
              history={{ past: h.past, cur: h.cur, future: h.future, jump: (i) => (h.jump(i), setDirty(true)) }}
              rate={p.rate}
              onClose={() => setLeftOpen(false)}
              onSeek={seek}
              onMarker={(id, patch) => commit({ ...p, markers: p.markers.map((m) => (m.id === id ? { ...m, ...patch } : m)).sort((a, b) => a.at - b.at) }, t.hMarker)}
              onMarkerDelete={(id) => commit({ ...p, markers: p.markers.filter((m) => m.id !== id) }, t.hMarkerDelete)}
              onAddMarker={addMarker}
              onExportLabels={exportLabels}
              onSourceToTrack={(s) => {
                const tr = newTrack(s.name);
                commit({ ...p, tracks: [...p.tracks, tr], clips: [...p.clips, { id: uid("c"), src: s.id, track: tr.id, name: s.name, start: pos.get(), offset: 0, dur: s.len, gain: 0, fadeIn: 0, fadeOut: 0 }] }, t.hImport);
              }}
            />
          </aside>
        )}
        <main className="flex min-w-0 flex-1 flex-col" aria-label={t.timeline}>
          {restore && (
            <div className="flex flex-wrap items-center gap-2 border-b border-border bg-brand-primary-light/50 px-3 py-2 text-sm" role="status">
              <span className="min-w-0 flex-1" dir="auto">
                {fmt(t.restoreAsk, { name: restore.name, when: new Date(restore.savedAt).toLocaleString() })}
              </span>
              <Button size="sm" variant="primary" onClick={doRestore}>
                {t.restore}
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  setRestore(null);
                  void clearSession();
                }}
              >
                {t.discard}
              </Button>
            </div>
          )}
          <Timeline
            t={t}
            project={shown}
            base={p}
            sources={sources}
            tick={h.srcTick + peakTick}
            view={view}
            setView={setView}
            sel={sel}
            setSel={setSel}
            selClip={selClip}
            setSelClip={setSelClip}
            focus={focus}
            setFocus={setFocus}
            pos={pos}
            onSeek={seek}
            snapOn={snapOn}
            tool={tool}
            loop={loop}
            rowH={rowH}
            onPreview={setPreview}
            onCommit={commit}
            onTrack={onTrack}
            onTrackAction={onTrackAction}
            onAddTrack={addTrack}
            onHover={setHover}
            onWidth={onWidth}
            onZoomAt={zoomAt}
            empty={<EmptyState t={t} c={c} onFiles={(f) => handleFiles(f)} onBlank={newBlank} onRecord={() => setDialog({ k: "record" })} onSample={openSample} />}
          />
        </main>
        {rightOpen && (
          <aside className={panelClass("end")} aria-label={t.propsPanel}>
            <Inspector
              t={t}
              p={p}
              sel={sel}
              setSel={setSel}
              clip={clipObj}
              track={p.tracks.find((x) => x.id === focus) ?? null}
              end={end}
              active={active}
              setActive={setActive}
              busy={!!busy}
              playing={playing && engineRef.current?.mode === "preview"}
              onClose={() => setRightOpen(false)}
              onClip={(patch) => clipObj && commit(updateClip(p, clipObj.id, patch), t.hClip)}
              onTrack={(patch, isCommit) => focus && onTrack(focus, patch, isCommit)}
              onRun={runTool}
              onPreview={previewTool}
              onStopPreview={stopPlay}
              onSelectAll={selectAll}
              onClipAction={(a) => (a === "split" ? split() : a === "duplicate" ? duplicate() : del())}
              targetLabel={(() => {
                const r = range();
                if (!r) return t.targetNone;
                if (hasSel) return fmt(t.targetSel, { a: fmtTime(r.a / p.rate, 3), b: fmtTime(r.b / p.rate, 3), n: r.tracks.length });
                if (clipObj) return fmt(t.targetClip, { name: clipObj.name });
                return t.targetAll;
              })()}
            />
          </aside>
        )}
        {busy && (
          <div className="absolute inset-0 z-40 grid place-items-center bg-surface-card/70 backdrop-blur-[1px]" role="status" aria-live="polite">
            <div className="w-72 max-w-[90%] space-y-3 rounded-2xl border border-border bg-surface-card p-4 shadow-elevated">
              <p className="text-sm text-text-primary" dir="auto">
                {busy.label}
              </p>
              <div className="h-2 overflow-hidden rounded-full bg-surface-section">
                <div className={cn("h-full rounded-full bg-brand-primary", busy.progress == null && "w-1/3 animate-pulse")} style={busy.progress != null ? { width: `${Math.round(busy.progress * 100)}%` } : undefined} />
              </div>
              {busy.cancel && (
                <Button size="sm" variant="secondary" onClick={busy.cancel}>
                  {t.cancel}
                </Button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* status bar */}
      <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-0.5 border-t border-border bg-surface-card px-3 py-1 text-xs text-text-secondary" dir="ltr">
        <span className="tabular-nums">{hover != null ? fmt(t.stCursor, { t: fmtTime(hover / p.rate, 3) }) : fmt(t.stLength, { t: fmtTime(end / p.rate, 2) })}</span>
        {hasSel && <span className="tabular-nums">{fmt(t.stSel, { a: fmtTime(sel!.a / p.rate, 3), b: fmtTime(sel!.b / p.rate, 3), d: fmtTime((sel!.b - sel!.a) / p.rate, 3) })}</span>}
        <span className="hidden tabular-nums sm:inline">{view.spp < 1 ? fmt(t.stZoomSamples, { n: (1 / view.spp).toFixed(1) }) : fmt(t.stZoom, { n: Math.round(p.rate / view.spp) })}</span>
        <span className="hidden tabular-nums sm:inline">{p.rate} Hz</span>
        {note && (
          <span className={cn("min-w-0 truncate", note.error ? "text-semantic-error" : "text-text-primary")} role={note.error ? "alert" : "status"} dir="auto">
            {note.text}
          </span>
        )}
        <span className="flex-1" />
        {dirty ? <span className="font-medium text-text-primary">{t.unsaved}</span> : has && <span>{t.allSaved}</span>}
        {saved !== "idle" && <span className={saved === "failed" ? "text-semantic-warning" : ""}>{saved === "saved" ? t.recoverySaved : t.recoveryFailed}</span>}
      </div>

      {dialog?.k === "export" && <ExportDialog t={t} c={c} p={p} sources={sources} sel={hasSel ? sel : null} preferSel={!!dialog.selection} name={name} onClose={() => setDialog(null)} onDone={(whole) => whole && setDirty(false)} />}
      {dialog?.k === "record" && (
        <RecordDialog
          t={t}
          at={pos.get()}
          rate={p.rate}
          canOverdub={end > 0}
          onClose={() => setDialog(null)}
          onOverdub={(on) => (on ? startPlay(pos.get(), Math.max(end, pos.get() + 1), null, pos.get()) : stopPlay())}
          onDone={async (blob, at) => {
            stopPlay();
            setDialog(null);
            try {
              const buf = await decodeFile(blob);
              await addBuffers([{ name: fmt(t.recordingN, { n: p.tracks.length + 1 }), buf }], "add", p.clips.length ? at : 0);
            } catch {
              say(t.recordFailed, true);
            }
          }}
        />
      )}
      {dialog?.k === "drop" && (
        <DropDialog
          t={t}
          count={dialog.files.length}
          onClose={() => setDialog(null)}
          onPick={(mode) => {
            const f = dialog.files;
            setDialog(null);
            void loadFiles(f, mode);
          }}
        />
      )}
      {dialog?.k === "convert" && <ConvertDialog t={t} files={dialog.files} onClose={() => setDialog(null)} onConvert={() => convertFiles(dialog.files, dialog.mode)} />}
      {dialog?.k === "confirmNew" && <DropDialog t={t} confirmNew onClose={() => setDialog(null)} onPick={() => newProject(true)} />}
      {dialog?.k === "shortcuts" && <ShortcutsDialog t={t} mod={mod} onClose={() => setDialog(null)} />}
      {dialog?.k === "about" && <AboutDialog t={t} onClose={() => setDialog(null)} />}
    </div>
  );
}

function TimeReadout({ pos, rate, label }: { pos: PosStore; rate: number; label: string }) {
  const f = useSyncExternalStore(pos.sub, pos.get, () => 0);
  return (
    <span className="mx-1 shrink-0 rounded-lg bg-surface-section px-2 py-1 font-mono text-sm text-text-primary tabular-nums" dir="ltr" aria-label={label} role="timer">
      {fmtTime(f / rate, 3)}
    </span>
  );
}
