"use client";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { Circle, Mic } from "@/components/icons";
import { Check, ErrorText, MoreOptions, Presets, baseName, usePresets, type ToolProps } from "./kit";
import { audioCtx, decodeAudio, type Pcm } from "./_media/audio";
import { AudioResult } from "./_media/ui";
import { LevelMeter, RecBar, Stage, TakeList, mediaSupported, supportedTypes, typeLabel, useDevices, useLevel, useRecorder, useTakes, type Take } from "./_media/rec";

export default function VoiceRecorder({ t, c }: ToolProps) {
  const [ok, setOk] = useState(true);
  const [types, setTypes] = useState<string[]>([]);
  const [mime, setMime] = useState("");
  const [micId, setMicId] = useState("");
  const [ns, setNs] = useState(true);
  const [ec, setEc] = useState(true);
  const [agc, setAgc] = useState(false);
  const presets = usePresets(
    [
      { id: "voice-note", label: t.pVoice, hint: t.pVoiceHint, values: { ns: true, ec: true, agc: true } },
      { id: "podcast", label: t.pPodcast, hint: t.pPodcastHint, values: { ns: true, ec: false, agc: false } },
      { id: "music", label: t.pMusic, hint: t.pMusicHint, values: { ns: false, ec: false, agc: false } },
    ],
    { ns: [ns, setNs], ec: [ec, setEc], agc: [agc, setAgc] },
  );
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [last, setLast] = useState<{ take: Take; pcm: Pcm } | null>(null);
  const mics = useDevices("audioinput");
  const takes = useTakes();
  const onDone = async (tk: Take) => {
    takes.add(tk);
    try {
      setLast({ take: tk, pcm: await decodeAudio(tk.blob) });
    } catch {
      setLast(null);
    }
  };
  const rec = useRecorder(onDone, "recording");
  const level = useLevel(stream, audioCtx);

  useEffect(() => {
    setOk(mediaSupported());
    const ty = supportedTypes("audio");
    setTypes(ty);
    setMime(ty[0] ?? "");
  }, []);
  useEffect(() => () => stream?.getTracks().forEach((tr) => tr.stop()), [stream]);

  async function start() {
    setErr(null);
    try {
      const s = await navigator.mediaDevices.getUserMedia({
        audio: { ...(micId ? { deviceId: { exact: micId } } : {}), noiseSuppression: ns, echoCancellation: ec, autoGainControl: agc, channelCount: { ideal: 2 } },
      });
      void mics.refresh();
      setStream(s);
      rec.start(s, mime, { audio: 192000 }, () => setStream(null));
    } catch {
      setErr(t.micDenied);
    }
  }

  if (!ok) return <p className="panel text-sm text-text-secondary">{t.unsupported}</p>;
  const busy = rec.state !== "idle";
  return (
    <div className="space-y-4">
      {!busy && <Presets ctl={presets} c={c} />}
      <div className="panel space-y-4">
        {rec.state === "idle" ? (
          <Stage icon={<Mic size={26} />}>
            <Button size="lg" variant="primary" className="gap-2" onClick={start} disabled={!mime}>
              <Circle size={14} className="fill-current" aria-hidden="true" />
              {t.startRec}
            </Button>
          </Stage>
        ) : (
          <div className="space-y-4 rounded-2xl border border-border bg-surface-section px-4 py-8">
            <RecBar rec={rec} t={t} />
            {stream && <LevelMeter level={level} label={t.micLevel} />}
          </div>
        )}
        <ErrorText msg={err} />
        <MoreOptions c={c}>
          <Select
            label={t.micDevice}
            value={micId}
            onChange={setMicId}
            containerClassName="w-64"
            disabled={busy}
            options={[{ value: "", label: t.defaultDevice }, ...mics.list.map((d, i) => ({ value: d.deviceId, label: d.label || `${t.microphone} ${i + 1}` }))]}
          />
          <Select label={t.format} value={mime} onChange={setMime} containerClassName="w-56" disabled={busy} options={types.map((m) => ({ value: m, label: typeLabel(m) }))} />
          <Check label={t.noiseSuppression} v={ns} set={setNs} disabled={busy} />
          <Check label={t.echoCancellation} v={ec} set={setEc} disabled={busy} />
          <Check label={t.autoGain} v={agc} set={setAgc} disabled={busy} />
        </MoreOptions>
      </div>
      {last && (
        <div className="space-y-2">
          <p className="text-sm text-text-secondary">{t.convertLatest}</p>
          <AudioResult pcm={last.pcm} t={t} c={c} name={baseName(last.take.name)} />
        </div>
      )}
      <TakeList takes={takes.takes} remove={(id) => (takes.remove(id), last?.take.id === id && setLast(null))} c={c} t={t} kind="audio" />
    </div>
  );
}
