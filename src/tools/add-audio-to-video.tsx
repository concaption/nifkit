"use client";
import { useEffect, useState } from "react";
import { Slider } from "@/components/ui/Slider";
import { Check, MoreOptions, Segmented, baseName, fmt, useUrlState, type ToolProps } from "./kit";
import { fmtTime } from "./_media/audio";
import { runFfmpeg } from "./_media/ffmpeg";
import { sampleAudio } from "./_media/sample";
import { AUDIO_ACCEPT, FileRow, MediaDrop, TimeInput } from "./_media/ui";
import { EVEN, VideoSource, VideoSplit, encodeArgs, extOf, mimeOf, useVideoFile } from "./_media/video";
import { Job } from "./_tk-video/job";

type Mode = "replace" | "mix";

/** Container and audio codec for a stream-copied video. Unknown containers are re-encoded to MP4. */
function target(ext: string, reencode: boolean): { ext: string; acodec: string[]; copy: boolean } {
  if (!reencode && (ext === "mp4" || ext === "m4v" || ext === "mov")) return { ext: ext === "mov" ? "mov" : "mp4", acodec: ["-c:a", "aac", "-b:a", "192k"], copy: true };
  if (!reencode && ext === "mkv") return { ext: "mkv", acodec: ["-c:a", "aac", "-b:a", "192k"], copy: true };
  if (!reencode && ext === "webm") return { ext: "webm", acodec: ["-c:a", "libopus", "-b:a", "160k"], copy: true };
  return { ext: "mp4", acodec: ["-c:a", "aac", "-b:a", "192k"], copy: false };
}

export default function AddAudioToVideo({ t, c }: ToolProps) {
  const v = useVideoFile();
  const [audio, setAudio] = useState<File | null>(null);
  const [aUrl, setAUrl] = useState<string | null>(null);
  const [mode, setMode] = useState<Mode>("replace");
  const [music, setMusic] = useState(100);
  const [orig, setOrig] = useState(100);
  const [loop, setLoop] = useState(true);
  const [fadeIn, setFadeIn] = useState(false);
  const [fadeOut, setFadeOut] = useState(true);
  const [offset, setOffset] = useState(0);
  const [skip, setSkip] = useState(0);
  const [reencode, setReencode] = useState(false);
  useUrlState({ mode: { value: mode, set: (x) => (x === "mix" || x === "replace") && setMode(x), default: "replace" } });
  useEffect(() => {
    if (!audio) return setAUrl(null);
    const u = URL.createObjectURL(audio);
    setAUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [audio]);
  useEffect(() => {
    if (mode === "mix") setMusic((m) => (m === 100 ? 60 : m));
  }, [mode]);

  if (!v.file) return <VideoSource v={v} t={t} c={c} />;
  const D = v.meta && isFinite(v.meta.duration) ? v.meta.duration : null;

  const audioPanel = audio ? (
    <div className="panel space-y-3">
      <span className="label">{t.music}</span>
      <FileRow file={audio} onChange={() => setAudio(null)} c={c} />
      {aUrl && <audio src={aUrl} controls className="w-full" aria-label={t.music} />}
    </div>
  ) : (
    <div className="space-y-2">
      <span className="label">{t.music}</span>
      <MediaDrop accept={AUDIO_ACCEPT} onFiles={(f) => setAudio(f[0])} c={c} hint={t.audioHint} make={() => sampleAudio()} label={t.trySampleAudio} />
    </div>
  );

  return (
    <VideoSplit source={<VideoSource v={v} t={t} c={c} />}>
      {audioPanel}
      <div className="panel space-y-4">
        <div>
          <span className="label">{t.mode}</span>
          <Segmented
            label={t.mode}
            value={mode}
            onChange={setMode}
            options={[
              { value: "replace", label: t.replace },
              { value: "mix", label: t.mix },
            ]}
          />
          <p className="mt-1.5 text-xs text-text-tertiary">{mode === "replace" ? t.replaceHint : t.mixHint}</p>
        </div>
        <Slider label={t.musicVolume} value={music} onChange={setMusic} min={0} max={200} step={5} showValue formatValue={(x) => `${x}%`} thumbLabel={t.musicVolume} />
        {mode === "mix" && <Slider label={t.origVolume} value={orig} onChange={setOrig} min={0} max={200} step={5} showValue formatValue={(x) => `${x}%`} thumbLabel={t.origVolume} />}
        <div className="flex flex-wrap gap-x-5 gap-y-2">
          <Check label={t.loopMusic} v={loop} set={setLoop} />
          <Check label={t.fadeIn} v={fadeIn} set={setFadeIn} />
          <Check label={t.fadeOut} v={fadeOut} set={setFadeOut} />
        </div>
        <MoreOptions c={c}>
          <TimeInput label={t.startAt} value={offset} onChange={setOffset} max={D ?? undefined} />
          <TimeInput label={t.skipMusic} value={skip} onChange={setSkip} />
          <Check label={t.reencode} v={reencode} set={setReencode} />
          <p className="w-full text-xs text-text-tertiary">{t.reencodeHint}</p>
        </MoreOptions>
        {D != null && <p className="text-xs text-text-tertiary">{fmt(t.lengthNote, { d: fmtTime(D) })}</p>}
      </div>
      <Job
        t={t}
        c={c}
        before={v.file.size}
        disabled={!audio}
        resetKey={[v.file.name, v.file.size, audio?.name, audio?.size, mode, music, orig, loop, fadeIn, fadeOut, offset, skip, reencode].join("|")}
        startLabel={t.addAudio}
        run={async (ctx) => {
          const file = v.file!;
          if (!audio) return t.needAudio;
          const vName = `video.${extOf(file.name)}`;
          const aName = `music.${extOf(audio.name)}`;
          const out = target(extOf(file.name), reencode);
          // Music chain: skip intro, delay, loop/trim to the video, volume, fades.
          const m: string[] = [];
          if (offset > 0) m.push(`adelay=${Math.round(offset * 1000)}:all=1`);
          if (D) m.push(`atrim=0:${D.toFixed(3)}`, "asetpts=PTS-STARTPTS");
          m.push(`volume=${(music / 100).toFixed(2)}`);
          if (fadeIn) m.push(`afade=t=in:st=${offset.toFixed(3)}:d=1.5`);
          if (fadeOut && D && D > 3) m.push(`afade=t=out:st=${(D - 2).toFixed(3)}:d=2`);
          const graph =
            mode === "mix"
              ? `[1:a]${m.join(",")}[m];[0:a]volume=${(orig / 100).toFixed(2)}[o];[o][m]amix=inputs=2:duration=longest:dropout_transition=0:normalize=0${D ? `,atrim=0:${D.toFixed(3)}` : ""}[aout]`
              : `[1:a]${m.join(",")}[aout]`;
          const args = [
            "-i", `@in/${vName}`,
            ...(loop ? ["-stream_loop", "-1"] : []),
            ...(skip > 0 ? ["-ss", skip.toFixed(3)] : []),
            "-i", `@in/${aName}`,
            "-filter_complex", graph,
            "-map", "0:v:0", "-map", "[aout]",
            ...(out.copy ? ["-c:v", "copy", ...out.acodec] : ["-vf", EVEN, ...encodeArgs("mp4", 21, 192)]),
            ...(D ? [] : ["-shortest"]),
            ...(out.ext === "mp4" || out.ext === "mov" ? ["-movflags", "+faststart"] : []),
          ];
          try {
            const blob = await runFfmpeg({
              inputs: [
                { name: vName, data: file },
                { name: aName, data: audio },
              ],
              args,
              output: `output.${out.ext}`,
              mime: mimeOf(out.ext),
              duration: D ?? undefined,
              onStatus: ctx.onStatus,
              onProgress: ctx.onProgress,
            });
            return { blob, name: `${baseName(file.name)}-with-audio.${out.ext}` };
          } catch (e) {
            const msg = e instanceof Error ? e.message : "";
            if (mode === "mix" && /matches no streams|0:a|Stream specifier/i.test(msg)) return t.noOriginalAudio;
            throw e;
          }
        }}
      />
    </VideoSplit>
  );
}
