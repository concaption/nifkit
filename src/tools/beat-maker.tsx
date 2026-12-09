"use client";
// Beat maker: a step-sequencer drum machine with synthesised kits, per-step velocity, swing, patterns and song
// chains, share links, and WAV/MIDI export. Research and spec: memory/discovery/tool-research/beat-maker.md (private).
// Drums are synthesised (_kit-audio/voices.ts), so there are no sample licences and it works offline.
import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from "react";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { ValueSlider } from "@/components/ui/ValueSlider";
import { Copy, Download, Link, Pause, Play, Redo2, Trash2, Undo2, Volume2, VolumeX } from "@/components/icons";
import { cn } from "@/lib/utils";
import { Chip, ChipGroup, MoreOptions, Segmented, copyText, download, fmt, useUndo, useUrlState, type ToolProps } from "./kit";
import { getCtx, renderOffline } from "./_kit-audio/audio";
import { LETTERS, LEVEL_GAIN, LEVEL_MIDI, MAX_PATTERNS, STARTERS, TRACKS, chainText, decodeSong, emptyPattern, encodeSong, hits, isEmpty, parseChain, resizePattern, songFromStarter, type Level, type Song } from "./_kit-audio/beat";
import { encodeWav, normalizePeak, writeMidi } from "./_kit-audio/export";
import { Transport } from "./_kit-audio/transport";
import { typingTarget } from "./_kit-audio/ui";
import { GM_DRUM, playDrum, type DrumId, type KitId } from "./_kit-audio/voices";

type PlayMode = "pattern" | "song";

export default function BeatMaker({ t, c }: ToolProps) {
  const undo = useUndo<Song>(() => songFromStarter(STARTERS[0]));
  const song = undo.state;
  const setSong = undo.set;
  const [cur, setCur] = useState(0); // pattern being edited
  const [mode, setMode] = useState<PlayMode>("pattern");
  const [paint, setPaint] = useState<Level>(2);
  const [muted, setMuted] = useState<Set<DrumId>>(new Set());
  const [solo, setSolo] = useState<Set<DrumId>>(new Set());
  const [playing, setPlaying] = useState(false);
  const [cursor, setCursor] = useState<{ p: number; s: number } | null>(null);
  const [chainDraft, setChainDraft] = useState(chainText(song.chain));
  const [starter, setStarter] = useState<string | null>("house");
  const [busy, setBusy] = useState<"" | "wav">("");
  const [note, setNote] = useState("");
  const [focus, setFocus] = useState({ r: 0, s: 0 });
  const [master, setMaster] = useState(80);

  // Share link: the whole song lives in ?beat=..., so the URL reopens it.
  const [code, setCode] = useState("");
  useEffect(() => setCode(encodeSong(song)), [song]);
  useUrlState({
    beat: {
      value: code,
      default: "",
      maxLen: 4000,
      set: (v: string) => {
        const s = decodeSong(v);
        if (s) {
          undo.reset(s);
          setChainDraft(chainText(s.chain));
          setStarter(null);
        }
      },
    },
  });

  const pattern = song.patterns[cur] ?? song.patterns[0];

  /* --------------------------------------------------------------- audio */

  const live = useRef({ song, muted, solo, mode, cur, master });
  live.current = { song, muted, solo, mode, cur, master };
  const out = useRef<GainNode | null>(null);
  const bus = () => {
    const ctx = getCtx();
    if (!out.current || out.current.context !== ctx) {
      const g = ctx.createGain();
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -8;
      comp.ratio.value = 3;
      g.connect(comp).connect(ctx.destination);
      out.current = g;
    }
    out.current.gain.value = (live.current.master / 100) * 0.9;
    return { ctx, dest: out.current };
  };
  useEffect(() => {
    if (out.current) out.current.gain.value = (master / 100) * 0.9;
  }, [master]);

  const audible = (d: DrumId, m: Set<DrumId>, so: Set<DrumId>) => (so.size ? so.has(d) : !m.has(d));

  const transport = useRef<Transport | null>(null);
  const stop = useCallback(() => {
    transport.current?.stop();
    transport.current = null;
    setPlaying(false);
    setCursor(null);
  }, []);

  const start = () => {
    const { ctx, dest } = bus();
    const pos = (step: number) => {
      const L = live.current;
      const len = L.song.steps;
      if (L.mode === "song") {
        const order = L.song.chain.length ? L.song.chain : [0];
        const bar = Math.floor(step / len) % order.length;
        return { p: order[bar], s: step % len };
      }
      return { p: L.cur, s: step % len };
    };
    const tr = new Transport(
      ctx,
      (e) => {
        const L = live.current;
        tr.bpm = L.song.bpm;
        tr.swing = L.song.swing;
        const { p, s } = pos(e.step);
        const pt = L.song.patterns[p];
        if (!pt) return;
        for (const d of TRACKS) {
          const lv = pt[d][s];
          if (lv && audible(d, L.muted, L.solo)) playDrum(ctx, dest, d, e.time, LEVEL_GAIN[lv] * (L.song.volume[d] ?? 0.8) * 1.1, L.song.kit);
        }
      },
      { bpm: song.bpm, stepsPerBeat: 4, swing: song.swing },
      (step) => setCursor(pos(step)),
    );
    transport.current = tr;
    tr.start();
    setPlaying(true);
  };
  useEffect(() => stop, [stop]);

  // Space plays and stops (outside text fields and buttons that use Space themselves).
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.code !== "Space" || typingTarget(e) || (e.target as HTMLElement).closest("button,[role=gridcell]")) return;
      e.preventDefault();
      if (transport.current) stop();
      else start();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // Follow the playing pattern in song mode, so the grid shows what you hear.
  useEffect(() => {
    if (mode === "song" && cursor && cursor.p !== cur) setCur(cursor.p);
  }, [cursor, mode, cur]);

  /* --------------------------------------------------------------- edit */

  const setStep = (d: DrumId, i: number, lv: Level, merge?: string) =>
    setSong(
      (s) => {
        if (s.patterns[cur][d][i] === lv) return s;
        const patterns = s.patterns.slice();
        const pt = { ...patterns[cur], [d]: patterns[cur][d].slice() };
        pt[d][i] = lv;
        patterns[cur] = pt;
        return { ...s, patterns };
      },
      merge ? { merge } : undefined,
    );

  // Paint by dragging: the first cell decides whether the stroke adds or removes.
  const stroke = useRef<{ lv: Level; id: string } | null>(null);
  const cellDown = (d: DrumId, i: number) => {
    const lv: Level = pattern[d][i] ? 0 : paint;
    stroke.current = { lv, id: `stroke-${Date.now()}` };
    setStep(d, i, lv, stroke.current.id);
    if (lv && !playing) {
      const { ctx, dest } = bus();
      playDrum(ctx, dest, d, ctx.currentTime, LEVEL_GAIN[lv] * (song.volume[d] ?? 0.8), song.kit);
    }
  };
  const cellEnter = (d: DrumId, i: number) => {
    if (stroke.current) setStep(d, i, stroke.current.lv, stroke.current.id);
  };
  useEffect(() => {
    const end = () => {
      if (stroke.current) undo.commit();
      stroke.current = null;
    };
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
    return () => {
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
    };
  }, [undo]);

  // Grid keyboard: arrows move, Space/Enter toggles, 1-3 set the velocity, 0 or Delete clears.
  const onCellKey = (e: KeyboardEvent<HTMLButtonElement>, r: number, s: number) => {
    const d = TRACKS[r];
    const rtl = getComputedStyle(e.currentTarget).direction === "rtl";
    let nr = r;
    let ns = s;
    if (e.key === "ArrowRight") ns = rtl ? s - 1 : s + 1;
    else if (e.key === "ArrowLeft") ns = rtl ? s + 1 : s - 1;
    else if (e.key === "ArrowDown") nr = r + 1;
    else if (e.key === "ArrowUp") nr = r - 1;
    else if (e.key === "Home") ns = 0;
    else if (e.key === "End") ns = song.steps - 1;
    else if (e.key === " " || e.key === "Enter") {
      e.preventDefault();
      setStep(d, s, pattern[d][s] ? 0 : paint);
      return;
    } else if (["1", "2", "3"].includes(e.key)) {
      setStep(d, s, Number(e.key) as Level);
      return;
    } else if (e.key === "0" || e.key === "Delete" || e.key === "Backspace") {
      setStep(d, s, 0);
      return;
    } else return;
    e.preventDefault();
    nr = Math.max(0, Math.min(TRACKS.length - 1, nr));
    ns = Math.max(0, Math.min(song.steps - 1, ns));
    setFocus({ r: nr, s: ns });
    document.getElementById(`bm-${nr}-${ns}`)?.focus();
  };

  const update = (patch: Partial<Song>, merge?: string) => setSong((s) => ({ ...s, ...patch }), merge ? { merge } : undefined);

  const setSteps = (n: 16 | 32) => setSong((s) => ({ ...s, steps: n, patterns: s.patterns.map((p) => resizePattern(p, n)) }));

  const addPattern = (copyFrom?: number) => {
    if (song.patterns.length >= MAX_PATTERNS) return;
    const idx = song.patterns.length;
    setSong((s) => ({ ...s, patterns: [...s.patterns, copyFrom != null ? resizePattern(s.patterns[copyFrom], s.steps) : emptyPattern(s.steps)] }));
    setCur(idx);
  };
  const clearPattern = () => setSong((s) => ({ ...s, patterns: s.patterns.map((p, i) => (i === cur ? emptyPattern(s.steps) : p)) }));
  const deletePattern = () => {
    if (song.patterns.length <= 1) return;
    setSong((s) => {
      const patterns = s.patterns.filter((_, i) => i !== cur);
      const chain = s.chain.filter((i) => i !== cur).map((i) => (i > cur ? i - 1 : i));
      return { ...s, patterns, chain: chain.length ? chain : [0] };
    });
    setCur((x) => Math.max(0, x - 1));
  };
  useEffect(() => setChainDraft(chainText(song.chain)), [song.chain]);
  const chainOk = parseChain(chainDraft, song.patterns.length);

  const loadStarter = (id: string) => {
    const st = STARTERS.find((s) => s.id === id);
    if (!st) return;
    setSong(songFromStarter(st));
    setCur(0);
    setStarter(id);
  };
  // Any manual edit means the song is no longer the plain starter.
  const starterSong = useRef<string>("");
  useEffect(() => {
    const st = STARTERS.find((s) => s.id === starter);
    if (st) starterSong.current = encodeSong(songFromStarter(st));
  }, [starter]);
  const starterActive = starter && code === starterSong.current ? starter : null;

  /* ------------------------------------------------------------- export */

  const order = mode === "song" ? song.chain : [cur, cur, cur, cur];
  const exportWav = async () => {
    setBusy("wav");
    try {
      const list = hits(song, order);
      const len = (order.length * song.steps * 60) / song.bpm / 4;
      const chans = await renderOffline(len + 1.8, (ctx, dest) => {
        for (const h of list) if (audible(h.drum, muted, solo)) playDrum(ctx, dest, h.drum, h.time + 0.02, LEVEL_GAIN[h.level] * (song.volume[h.drum] ?? 0.8) * 1.1, song.kit);
      });
      normalizePeak(chans);
      download(new Blob([encodeWav(chans, 44100)], { type: "audio/wav" }), `beat-${song.bpm}bpm.wav`, "audio/wav");
    } finally {
      setBusy("");
    }
  };
  const exportMidi = () => {
    const list = hits(song, order, true);
    const notes = list.filter((h) => audible(h.drum, muted, solo)).map((h) => ({ time: h.time, duration: 60 / song.bpm / 8, midi: GM_DRUM[h.drum], velocity: Math.round(LEVEL_MIDI[h.level] * (0.5 + 0.5 * (song.volume[h.drum] ?? 0.8))), channel: 9 }));
    download(new Blob([writeMidi([{ notes, channel: 9, name: t.trackName }], { bpm: song.bpm })], { type: "audio/midi" }), `beat-${song.bpm}bpm.mid`, "audio/midi");
  };
  const share = async () => {
    try {
      // Write the URL now (the URL hook debounces), so the copied link always has the latest beat.
      const u = new URL(window.location.href);
      u.searchParams.set("beat", encodeSong(song));
      u.searchParams.delete("preset");
      window.history.replaceState(window.history.state, "", u.toString());
      await copyText(u.toString());
      setNote(t.linkCopied);
    } catch {
      setNote(t.linkFailed);
    }
    window.setTimeout(() => setNote(""), 2500);
  };

  /* ------------------------------------------------------------ render */

  const usedLetters = song.patterns.map((p, i) => ({ value: i, label: LETTERS[i], title: isEmpty(p) ? t.emptyPattern : undefined }));
  const kitOptions: { value: KitId; label: string }[] = (["boom", "punch", "studio", "lofi"] as KitId[]).map((k) => ({ value: k, label: t[`kit_${k}`] }));

  return (
    <div className="space-y-4">
      <ChipGroup label={t.starters} showLabel="inline" value={starterActive} onChange={loadStarter} options={STARTERS.map((s) => ({ value: s.id, label: t[`st_${s.id}`] ?? s.id }))} />

      <div className="panel flex flex-wrap items-center gap-3">
        <Button variant="primary" onClick={() => (playing ? stop() : start())} aria-keyshortcuts="Space">
          {playing ? <Pause size={18} aria-hidden="true" /> : <Play size={18} aria-hidden="true" />}
          {playing ? t.stop : t.play}
        </Button>
        <Segmented
          value={mode}
          onChange={setMode}
          label={t.playMode}
          options={[
            { value: "pattern", label: t.loopPattern },
            { value: "song", label: t.playSong },
          ]}
          size="sm"
        />
        <div className="min-w-44 flex-1">
          <ValueSlider label={t.tempo} value={song.bpm} onChange={(v) => update({ bpm: v }, "bpm")} onChangeEnd={() => undo.commit()} min={60} max={200} step={1} unit=" BPM" size="compact" defaultValue={120} />
        </div>
        <div className="min-w-40 flex-1">
          <ValueSlider label={t.swing} value={Math.round(song.swing * 100)} onChange={(v) => update({ swing: v / 100 }, "swing")} onChangeEnd={() => undo.commit()} min={0} max={75} step={1} unit="%" size="compact" defaultValue={0} />
        </div>
      </div>

      <div className="panel space-y-3 p-3 sm:p-4">
        <div className="flex flex-wrap items-center gap-2">
          <ChipGroup label={t.pattern} showLabel="inline" value={cur} onChange={(v) => setCur(v)} options={usedLetters} size="sm" />
          {song.patterns.length < MAX_PATTERNS && (
            <>
              <Button size="sm" variant="ghost" onClick={() => addPattern()}>
                {t.newPattern}
              </Button>
              <Button size="sm" variant="ghost" onClick={() => addPattern(cur)}>
                <Copy size={14} aria-hidden="true" />
                {fmt(t.copyPattern, { p: LETTERS[cur] })}
              </Button>
            </>
          )}
          <div className="ms-auto flex items-center gap-1">
            <IconButton label={t.undo} size="sm" variant="ghost" onClick={undo.undo} disabled={!undo.canUndo}>
              <Undo2 className="rtl:-scale-x-100" />
            </IconButton>
            <IconButton label={t.redo} size="sm" variant="ghost" onClick={undo.redo} disabled={!undo.canRedo}>
              <Redo2 className="rtl:-scale-x-100" />
            </IconButton>
            <IconButton label={fmt(t.clearPattern, { p: LETTERS[cur] })} size="sm" variant="ghost" onClick={clearPattern}>
              <Trash2 />
            </IconButton>
          </div>
        </div>

        {/* The step grid is a timeline and always runs left to right, so the scroller is LTR too: in an RTL scroller
            the scroll origin is the right edge and the sticky labels would sit over the last steps. */}
        <div className="overflow-x-auto overscroll-x-contain pb-1" dir="ltr">
          <div role="grid" aria-label={fmt(t.gridLabel, { p: LETTERS[cur] })} className="min-w-max space-y-1">
            {TRACKS.map((d, r) => {
              const isMuted = muted.has(d);
              const isSolo = solo.has(d);
              const heard = audible(d, muted, solo);
              return (
                <div role="row" key={d} className="flex items-center gap-1.5">
                  <div role="rowheader" className="sticky left-0 z-10 flex w-[124px] shrink-0 items-center gap-0.5 bg-surface-card pe-1 shadow-[6px_0_0_0_var(--color-surface-card)] sm:w-[140px]">
                    <button
                      type="button"
                      className={cn("line-clamp-2 min-w-0 flex-1 break-words rounded-md px-1 py-0.5 text-start text-[11px] font-medium leading-tight sm:text-xs", heard ? "text-text-primary" : "text-text-tertiary line-through")}
                      onClick={() => {
                        const { ctx, dest } = bus();
                        playDrum(ctx, dest, d, ctx.currentTime, 0.8 * (song.volume[d] ?? 0.8), song.kit);
                      }}
                      title={t.preview}
                    >
                      {t[`dr_${d}`]}
                    </button>
                    <Chip size="sm" active={isMuted} aria-label={fmt(t.muteTrack, { track: t[`dr_${d}`] })} title={t.mute} onClick={() => setMuted((m) => { const n = new Set(m); if (n.has(d)) n.delete(d); else n.add(d); return n; })}>
                      M
                    </Chip>
                    <Chip size="sm" active={isSolo} aria-label={fmt(t.soloTrack, { track: t[`dr_${d}`] })} title={t.solo} onClick={() => setSolo((m) => { const n = new Set(m); if (n.has(d)) n.delete(d); else n.add(d); return n; })}>
                      S
                    </Chip>
                  </div>
                  {pattern[d].map((lv, i) => {
                    const here = cursor && cursor.p === cur && cursor.s === i;
                    return (
                      <button
                        key={i}
                        id={`bm-${r}-${i}`}
                        type="button"
                        role="gridcell"
                        tabIndex={focus.r === r && focus.s === i ? 0 : -1}
                        aria-label={fmt(t.cellLabel, { track: t[`dr_${d}`], step: i + 1 }) + (lv ? `, ${t[`lv_${lv}`]}` : "")}
                        aria-pressed={lv > 0}
                        onPointerDown={(e) => {
                          if (e.pointerType === "mouse" && e.button !== 0) return;
                          e.currentTarget.releasePointerCapture?.(e.pointerId);
                          setFocus({ r, s: i });
                          cellDown(d, i);
                        }}
                        onPointerEnter={() => cellEnter(d, i)}
                        onKeyDown={(e) => onCellKey(e, r, i)}
                        onFocus={() => setFocus({ r, s: i })}
                        className={cn(
                          "h-8 w-7 shrink-0 touch-none rounded-md border transition-colors duration-75 focus-visible:shadow-focus focus-visible:outline-none motion-reduce:transition-none sm:w-8",
                          i % 4 === 0 && i > 0 && "ms-1.5",
                          lv === 0 && (Math.floor(i / 4) % 2 ? "border-border bg-surface-section" : "border-border bg-surface-card"),
                          lv === 1 && "border-brand-primary/50 bg-brand-primary/35",
                          lv === 2 && "border-brand-primary/80 bg-brand-primary/70",
                          lv === 3 && "border-brand-primary bg-brand-primary",
                          here && "ring-2 ring-text-primary ring-offset-1 ring-offset-surface-card",
                          !heard && lv > 0 && "opacity-40",
                        )}
                      />
                    );
                  })}
                </div>
              );
            })}
            <div className="flex items-center gap-1.5" aria-hidden="true">
              <div className="w-[124px] shrink-0 sm:w-[140px]" />
              {Array.from({ length: song.steps }, (_, i) => (
                <span key={i} className={cn("w-7 shrink-0 text-center text-[10px] tabular-nums sm:w-8", i % 4 === 0 ? "text-text-secondary" : "text-transparent", i % 4 === 0 && i > 0 && "ms-1.5")}>
                  {i / 4 + 1}
                </span>
              ))}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <ChipGroup
            label={t.velocity}
            showLabel="inline"
            value={paint}
            onChange={(v) => setPaint(v as Level)}
            options={[
              { value: 1, label: t.lv_1 },
              { value: 2, label: t.lv_2 },
              { value: 3, label: t.lv_3 },
            ]}
            size="sm"
          />
          <p className="text-[13px] text-text-secondary" dir="auto">{t.gridHint}</p>
        </div>
      </div>

      <div className="panel space-y-3">
        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-56 flex-1">
            <Input label={t.songChain} value={chainDraft} onChange={(e) => setChainDraft(e.target.value)} onBlur={() => chainOk && update({ chain: chainOk })} onKeyDown={(e) => e.key === "Enter" && chainOk && update({ chain: chainOk })} dir="ltr" error={chainOk ? undefined : fmt(t.chainBad, { last: LETTERS[song.patterns.length - 1] })} />
          </div>
          <Select label={t.kit} value={song.kit} onChange={(v) => update({ kit: v as KitId })} options={kitOptions} containerClassName="w-44" />
        </div>
        <p className="text-[13px] text-text-secondary">{fmt(t.chainHint, { n: song.chain.length, secs: Math.round((song.chain.length * song.steps * 15) / song.bpm) })}</p>
      </div>

      <div className="panel flex flex-wrap items-center gap-2">
        <Button variant="secondary" onClick={exportWav} isLoading={busy === "wav"}>
          <Download size={16} aria-hidden="true" />
          WAV
        </Button>
        <Button variant="secondary" onClick={exportMidi}>
          <Download size={16} aria-hidden="true" />
          MIDI
        </Button>
        <Button variant="secondary" onClick={share}>
          <Link size={16} aria-hidden="true" />
          {t.shareLink}
        </Button>
        <span className="text-[13px] text-text-secondary" aria-live="polite">
          {note || (mode === "song" ? t.exportSong : fmt(t.exportPattern, { p: LETTERS[cur] }))}
        </span>
      </div>

      <MoreOptions c={c}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Segmented
            value={String(song.steps) as "16" | "32"}
            onChange={(v) => setSteps(v === "32" ? 32 : 16)}
            label={t.steps}
            showLabel
            options={[
              { value: "16", label: t.steps16 },
              { value: "32", label: t.steps32 },
            ]}
          />
          <ValueSlider label={t.master} value={master} onChange={setMaster} min={0} max={100} step={1} unit="%" defaultValue={80} />
        </div>
        <div className="grid gap-x-4 gap-y-2 sm:grid-cols-2">
          {TRACKS.map((d) => (
            <ValueSlider
              key={d}
              size="compact"
              label={t[`dr_${d}`]}
              value={Math.round((song.volume[d] ?? 0.8) * 100)}
              onChange={(v) => update({ volume: { ...song.volume, [d]: v / 100 } }, `vol-${d}`)}
              onChangeEnd={() => undo.commit()}
              min={0}
              max={100}
              step={1}
              unit="%"
              defaultValue={80}
              end={song.volume[d] === 0 ? <VolumeX size={14} aria-hidden="true" /> : <Volume2 size={14} aria-hidden="true" />}
            />
          ))}
        </div>
        {song.patterns.length > 1 && (
          <Button variant="ghost" size="sm" onClick={deletePattern}>
            <Trash2 size={14} aria-hidden="true" />
            {fmt(t.deletePattern, { p: LETTERS[cur] })}
          </Button>
        )}
        <p className="text-[13px] text-text-secondary">{t.aboutSounds}</p>
      </MoreOptions>
    </div>
  );
}
