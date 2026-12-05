"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Download, ImagePlus, ListOrdered, Trash2, X } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { Textarea } from "@/components/ui/Textarea";
import { cn } from "@/lib/utils";
import { Check, ErrorText, FileDrop, MoreOptions, Panel, Segmented, download, fmt, formatBytes, type ToolProps } from "./kit";
import { EMPTY, GENRES, parse, write, type Parsed, type Tags } from "./_media-2/id3";

type Item = { id: number; file: File; parsed: Parsed; tags: Tags; dirty: boolean };
type TextKey = Exclude<keyof Tags, "pictures">;
const ALBUM_KEYS: (keyof Tags)[] = ["album", "albumArtist", "year", "genre", "composer", "publisher", "copyright", "pictures"];
let nextId = 1;

function useUrl(data: Uint8Array | null | undefined, mime: string) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    if (!data) return setUrl("");
    const u = URL.createObjectURL(new Blob([data as Uint8Array<ArrayBuffer>], { type: mime }));
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [data, mime]);
  return url;
}

/** A small test MP3 (silent MPEG frames) with a few tags, so the editor can be tried without a file. */
function sampleMp3(): File {
  // MPEG-1 Layer III, 128 kbps, 44.1 kHz, frame of 417 bytes; header FF FB 90 00, rest zero = digital silence.
  const frame = new Uint8Array(417);
  frame.set([0xff, 0xfb, 0x90, 0x00]);
  const audio = new Uint8Array(417 * 120);
  for (let i = 0; i < 120; i++) audio.set(frame, i * 417);
  const p = parse(audio);
  const blob = write(p, { ...EMPTY, title: "Sample Track", artist: "Sample Artist", album: "Sample Album", year: "2026", track: "1/10", genre: "Electronic", pictures: [] }, 3, false);
  return new File([blob], "sample-track.mp3", { type: "audio/mpeg" });
}

export default function AudioTagEditor({ t, c }: ToolProps) {
  const [items, setItems] = useState<Item[]>([]);
  const [sel, setSel] = useState<number | null>(null);
  const [ver, setVer] = useState<"3" | "4">("3");
  const [v1, setV1] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [zipping, setZipping] = useState(false);
  const coverIn = useRef<HTMLInputElement>(null);

  const add = useCallback(async (files: File[]) => {
    setErr(null);
    const list: Item[] = [];
    let bad = 0;
    for (const f of files) {
      if (!/\.mp3$/i.test(f.name) && f.type !== "audio/mpeg") {
        bad++;
        continue;
      }
      try {
        const parsed = parse(new Uint8Array(await f.arrayBuffer()));
        list.push({ id: nextId++, file: f, parsed, tags: { ...parsed.tags, pictures: [...parsed.tags.pictures] }, dirty: false });
      } catch {
        bad++;
      }
    }
    if (bad) setErr(fmt(t.skipped, { n: bad }));
    if (list.length) {
      setItems((cur) => [...cur, ...list]);
      setSel((s) => s ?? list[0].id);
      if (list.some((i) => i.parsed.hadV1)) setV1(true);
    }
  }, [t.skipped]);

  const item = items.find((i) => i.id === sel) ?? null;
  const tags = item?.tags ?? EMPTY;
  const cover = tags.pictures.find((p) => p.type === 3) ?? tags.pictures[0];
  const coverUrl = useUrl(cover?.data, cover?.mime ?? "image/jpeg");
  const [dur, setDur] = useState<number | null>(null);
  const audioUrl = useMemo(() => (item ? URL.createObjectURL(item.file) : ""), [item?.file]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => void (audioUrl && URL.revokeObjectURL(audioUrl)), [audioUrl]);
  useEffect(() => setDur(null), [audioUrl]);

  const edit = (patch: Partial<Tags>, id = sel) => setItems((cur) => cur.map((i) => (i.id === id ? { ...i, tags: { ...i.tags, ...patch }, dirty: true } : i)));
  const field = (k: TextKey) => ({
    value: tags[k],
    dir: "auto" as const,
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => edit({ [k]: e.target.value } as Partial<Tags>),
  });

  const save = (i: Item) => write(i.parsed, i.tags, +ver as 3 | 4, v1);
  const fileName = (i: Item) => i.file.name.replace(/\.mp3$/i, "") + ".mp3";

  async function downloadAll() {
    if (items.length === 1) return download(save(items[0]), fileName(items[0]));
    setZipping(true);
    try {
      const { default: JSZip } = await import("jszip");
      const zip = new JSZip();
      const used = new Set<string>();
      for (const i of items) {
        let n = fileName(i),
          k = 1;
        while (used.has(n)) n = fileName(i).replace(/\.mp3$/, `-${++k}.mp3`);
        used.add(n);
        zip.file(n, save(i));
      }
      download(await zip.generateAsync({ type: "blob" }), "tagged-mp3s.zip");
    } finally {
      setZipping(false);
    }
  }

  if (!items.length)
    return (
      <div className="space-y-2">
        <FileDrop c={c} accept=".mp3,audio/mpeg" multiple onFiles={add} hint={t.dropHint} sample={() => [sampleMp3()]} />
        <ErrorText msg={err} />
      </div>
    );

  return (
    <div className="space-y-4">
      {items.length > 1 && (
        <Panel className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm font-medium text-text-primary">{fmt(t.files, { n: items.length })}</span>
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                variant="ghost"
                className="gap-1.5"
                onClick={() => setItems((cur) => cur.map((i, k) => ({ ...i, tags: { ...i.tags, track: `${k + 1}/${cur.length}` }, dirty: true })))}
              >
                <ListOrdered size={14} aria-hidden="true" />
                {t.numberTracks}
              </Button>
              {item && (
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    const patch: Partial<Tags> = {};
                    for (const k of ALBUM_KEYS) (patch as Record<string, unknown>)[k] = k === "pictures" ? [...item.tags.pictures] : item.tags[k];
                    setItems((cur) => cur.map((i) => (i.id === item.id ? i : { ...i, tags: { ...i.tags, ...patch }, dirty: true })));
                  }}
                >
                  {t.applyAlbum}
                </Button>
              )}
            </div>
          </div>
          <ul className="max-h-64 divide-y divide-border overflow-auto rounded-xl border border-border">
            {items.map((i, k) => (
              <li key={i.id} className={cn("flex items-center gap-2 px-3 py-2", i.id === sel && "bg-brand-primary-light")}>
                <button type="button" className="min-w-0 flex-1 text-start focus-visible:shadow-focus focus-visible:outline-none" onClick={() => setSel(i.id)} aria-current={i.id === sel}>
                  <span className="block truncate text-sm text-text-primary" dir="auto">
                    {k + 1}. {i.tags.title || i.file.name}
                  </span>
                  <span className="block truncate text-xs text-text-tertiary" dir="auto">
                    {[i.tags.artist, i.file.name].filter(Boolean).join(" · ")}
                    {i.dirty && ` · ${t.edited}`}
                  </span>
                </button>
                <IconButton
                  label={c.remove}
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    setItems((cur) => cur.filter((x) => x.id !== i.id));
                    if (sel === i.id) setSel(items.find((x) => x.id !== i.id)?.id ?? null);
                  }}
                >
                  <X aria-hidden="true" />
                </IconButton>
              </li>
            ))}
          </ul>
        </Panel>
      )}

      {item && (
        <div className="grid items-start gap-4 lg:grid-cols-[220px_minmax(0,1fr)]">
          <div className="space-y-3">
            <div className="relative aspect-square w-full max-w-[220px] overflow-hidden rounded-2xl border border-border bg-surface-section">
              {coverUrl ? (
                <img src={coverUrl} alt={t.cover} className="h-full w-full object-cover" />
              ) : (
                <span className="absolute inset-0 grid place-items-center text-sm text-text-tertiary">{t.noCover}</span>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="secondary" className="gap-1.5" onClick={() => coverIn.current?.click()}>
                <ImagePlus size={14} aria-hidden="true" />
                {cover ? t.replaceCover : t.addCover}
              </Button>
              {cover && (
                <IconButton label={t.removeCover} size="sm" variant="ghost" onClick={() => edit({ pictures: [] })}>
                  <Trash2 aria-hidden="true" />
                </IconButton>
              )}
            </div>
            {cover && <p className="text-xs text-text-tertiary tabular-nums" dir="ltr">{`${cover.mime.replace("image/", "").toUpperCase()} · ${formatBytes(cover.data.length)}`}</p>}
            <input
              ref={coverIn}
              type="file"
              accept="image/jpeg,image/png"
              hidden
              onChange={async (e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (!f) return;
                const data = new Uint8Array(await f.arrayBuffer());
                edit({ pictures: [{ mime: f.type === "image/png" ? "image/png" : "image/jpeg", type: 3, desc: "", data }, ...tags.pictures.filter((p) => p.type !== 3)] });
              }}
            />
            <audio src={audioUrl} controls preload="metadata" className="w-full" aria-label={t.preview} onLoadedMetadata={(e) => setDur(e.currentTarget.duration)} />
            <p className="text-xs text-text-tertiary tabular-nums" dir="ltr">
              {formatBytes(item.file.size)}
              {dur && isFinite(dur) ? ` · ${Math.floor(dur / 60)}:${String(Math.round(dur % 60)).padStart(2, "0")} · ~${Math.round((item.parsed.audio.length * 8) / dur / 1000)} kbps` : ""}
              {` · ${item.parsed.hadV2 ? `ID3v2.${item.parsed.version}` : t.noTag}${item.parsed.hadV1 ? " + ID3v1" : ""}`}
            </p>
          </div>
          <Panel className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <Input label={t.title} {...field("title")} />
              <Input label={t.artist} {...field("artist")} />
              <Input label={t.album} {...field("album")} />
              <Input label={t.albumArtist} {...field("albumArtist")} />
              <div className="grid grid-cols-3 gap-3 sm:col-span-2">
                <Input label={t.year} {...field("year")} inputMode="numeric" />
                <Input label={t.track} {...field("track")} placeholder="1/12" />
                <Input label={t.disc} {...field("disc")} placeholder="1/1" />
              </div>
              <Input label={t.genre} {...field("genre")} list="id3-genres" />
              <Input label={t.composer} {...field("composer")} />
              <datalist id="id3-genres">
                {GENRES.map((g) => (
                  <option key={g} value={g} />
                ))}
              </datalist>
            </div>
            <Textarea label={t.comment} rows={2} {...field("comment")} />
            <MoreOptions c={c}>
              <div className="grid w-full gap-3 sm:grid-cols-3">
                <Input label={t.bpm} {...field("bpm")} inputMode="numeric" />
                <Input label={t.publisher} {...field("publisher")} />
                <Input label={t.copyright} {...field("copyright")} />
              </div>
              <div className="w-full">
                <Textarea label={t.lyrics} rows={6} {...field("lyrics")} />
              </div>
            </MoreOptions>
          </Panel>
        </div>
      )}

      <Panel className="space-y-3">
        <div className="flex flex-wrap items-end gap-4">
          <Segmented
            label={t.tagVersion}
            showLabel
            value={ver}
            onChange={setVer}
            options={[
              { value: "3", label: "ID3v2.3" },
              { value: "4", label: "ID3v2.4" },
            ]}
          />
          <Check label={t.writeV1} v={v1} set={setV1} />
          <div className="ms-auto flex flex-wrap gap-2">
            {item && items.length > 1 && (
              <Button variant="secondary" className="gap-1.5" onClick={() => download(save(item), fileName(item))}>
                <Download size={15} aria-hidden="true" />
                {t.saveThis}
              </Button>
            )}
            <Button variant="primary" className="gap-1.5" isLoading={zipping} onClick={downloadAll}>
              <Download size={15} aria-hidden="true" />
              {items.length > 1 ? t.saveAll : t.save}
            </Button>
          </div>
        </div>
        <p className="text-xs text-text-tertiary">{t.versionHint}</p>
      </Panel>
      <FileDrop c={c} accept=".mp3,audio/mpeg" multiple compact onFiles={add} hint={t.addMore} />
      <ErrorText msg={err} />
    </div>
  );
}
