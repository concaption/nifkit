"use client";
import { useEffect, useMemo, useState } from "react";
import { Play } from "@/components/icons";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Check, EmptyState, MoreOptions, Output, Panel, Segmented, fmt, type ToolProps } from "./kit";
import { cn } from "@/lib/utils";
import { formatTime, parseTime, parseYouTube } from "./_social-2/yt";

/** The video player being previewed (content colours, fixed in every theme; the radius is the user's setting). */
const PLAYER = { frame: "bg-[#0f0f0f] text-white/80", button: "bg-[#ff0033]" } as const;

type Size = "responsive" | "fixed";
type Ratio = "16/9" | "4/3" | "9/16" | "1/1" | "21/9";
type Style = "aspect" | "padding" | "iframe";

const escAttr = (s: string) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

export default function YoutubeEmbedCode({ t, c }: ToolProps) {
  const [url, setUrl] = useState("");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [autoplay, setAutoplay] = useState(false);
  const [mute, setMute] = useState(false);
  const [loop, setLoop] = useState(false);
  const [controls, setControls] = useState(true);
  const [privacy, setPrivacy] = useState(true);
  const [related, setRelated] = useState(true);
  const [captions, setCaptions] = useState(false);
  const [playsinline, setPlaysinline] = useState(true);
  const [keyboard, setKeyboard] = useState(true);
  const [fullscreen, setFullscreen] = useState(true);
  const [lazy, setLazy] = useState(true);
  const [lang, setLang] = useState("");
  const [title, setTitle] = useState("");
  const [size, setSize] = useState<Size>("responsive");
  const [ratio, setRatio] = useState<Ratio>("16/9");
  const [style, setStyle] = useState<Style>("aspect");
  const [w, setW] = useState("560");
  const [h, setH] = useState("315");
  const [maxW, setMaxW] = useState("");
  const [radius, setRadius] = useState("0");

  const ref = parseYouTube(url);
  const id = ref?.id ?? "";
  const list = ref?.list ?? "";
  // A Shorts link defaults to a vertical player.
  useEffect(() => {
    if (ref?.shorts) setRatio("9/16");
    if (ref?.t !== undefined) setStart(formatTime(ref.t));
  }, [url]); // eslint-disable-line react-hooks/exhaustive-deps

  const s = start.trim() ? parseTime(start) : null;
  const e = end.trim() ? parseTime(end) : null;
  const badStart = !!start.trim() && s === null;
  const badEnd = !!end.trim() && (e === null || (s !== null && e !== null && e <= s));

  const src = useMemo(() => {
    if (!id && !list) return "";
    const host = privacy ? "https://www.youtube-nocookie.com" : "https://www.youtube.com";
    const p = new URLSearchParams();
    if (list) p.set("list", list);
    if (s) p.set("start", String(s));
    if (e && !badEnd) p.set("end", String(e));
    if (autoplay) p.set("autoplay", "1");
    if (mute || autoplay) p.set("mute", "1");
    if (loop) {
      p.set("loop", "1");
      if (id && !list) p.set("playlist", id);
    }
    if (!controls) p.set("controls", "0");
    if (!related) p.set("rel", "0");
    if (captions) p.set("cc_load_policy", "1");
    if (lang.trim()) {
      p.set("hl", lang.trim());
      if (captions) p.set("cc_lang_pref", lang.trim());
    }
    if (playsinline) p.set("playsinline", "1");
    if (!keyboard) p.set("disablekb", "1");
    if (!fullscreen) p.set("fs", "0");
    const qs = p.toString();
    return `${host}/embed/${id || "videoseries"}${qs ? `?${qs}` : ""}`;
  }, [id, list, privacy, s, e, badEnd, autoplay, mute, loop, controls, related, captions, lang, playsinline, keyboard, fullscreen]);

  const code = useMemo(() => {
    if (!src) return "";
    const allow = `accelerometer; ${autoplay ? "autoplay; " : ""}clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share`;
    const attrs = [
      `src="${escAttr(src)}"`,
      `title="${escAttr(title.trim() || t.defaultTitle)}"`,
      `frameborder="0"`,
      `allow="${allow}"`,
      `referrerpolicy="strict-origin-when-cross-origin"`,
      fullscreen ? "allowfullscreen" : "",
      lazy ? `loading="lazy"` : "",
    ].filter(Boolean);
    const r = +radius ? `border-radius:${+radius}px;` : "";
    if (size === "fixed") return `<iframe width="${+w || 560}" height="${+h || 315}" ${attrs.join(" ")}${r ? ` style="${r}"` : ""}></iframe>`;
    const mw = +maxW ? `max-width:${+maxW}px;` : "";
    const [rw, rh] = ratio.split("/").map(Number);
    if (style === "iframe") return `<iframe ${attrs.join(" ")} style="display:block;width:100%;${mw}height:auto;aspect-ratio:${rw}/${rh};border:0;${r}"></iframe>`;
    if (style === "aspect")
      return `<div style="position:relative;width:100%;${mw}aspect-ratio:${rw}/${rh};${r}overflow:hidden">\n  <iframe ${attrs.join(" ")} style="position:absolute;inset:0;width:100%;height:100%;border:0"></iframe>\n</div>`;
    const pad = +((rh / rw) * 100).toFixed(4);
    return `<div style="${mw}">\n  <div style="position:relative;padding-bottom:${pad}%;height:0;${r}overflow:hidden">\n    <iframe ${attrs.join(" ")} style="position:absolute;top:0;left:0;width:100%;height:100%;border:0"></iframe>\n  </div>\n</div>`;
  }, [src, autoplay, title, fullscreen, lazy, size, w, h, maxW, ratio, style, radius, t.defaultTitle]);

  const markdown = id ? `[![${title.trim() || t.defaultTitle}](https://img.youtube.com/vi/${id}/hqdefault.jpg)](https://www.youtube.com/watch?v=${id}${s ? `&t=${s}s` : ""})` : "";
  const [rw, rh] = ratio.split("/").map(Number);

  return (
    <div className="space-y-4">
      <Panel className="space-y-4">
        <Input label={t.url} value={url} onChange={(ev) => setUrl(ev.target.value)} dir="ltr" placeholder="https://www.youtube.com/watch?v=..." error={url.trim() && !id && !list ? t.badUrl : undefined} />
        <div className="grid gap-4 sm:grid-cols-2">
          <Input label={t.start} value={start} onChange={(ev) => setStart(ev.target.value)} dir="ltr" placeholder="0:45" error={badStart ? t.badTime : undefined} />
          <Input label={t.end} value={end} onChange={(ev) => setEnd(ev.target.value)} dir="ltr" placeholder="2:10" error={badEnd ? t.badEnd : undefined} />
        </div>
        <div className="grid gap-x-5 sm:grid-cols-2 lg:grid-cols-3">
          <Check label={t.privacy} v={privacy} set={setPrivacy} />
          <Check label={t.autoplay} v={autoplay} set={setAutoplay} />
          <Check label={t.mute} v={mute || autoplay} set={setMute} disabled={autoplay} />
          <Check label={t.loop} v={loop} set={setLoop} />
          <Check label={t.controls} v={controls} set={setControls} />
          <Check label={t.related} v={related} set={setRelated} />
        </div>
        {autoplay && <p className="text-xs text-text-tertiary">{t.autoplayNote}</p>}
        <MoreOptions c={c}>
          <Check label={t.captions} v={captions} set={setCaptions} />
          <Check label={t.playsinline} v={playsinline} set={setPlaysinline} />
          <Check label={t.keyboard} v={keyboard} set={setKeyboard} />
          <Check label={t.fullscreen} v={fullscreen} set={setFullscreen} />
          <Check label={t.lazy} v={lazy} set={setLazy} />
          <div className="w-full sm:w-40">
            <Input label={t.lang} value={lang} onChange={(ev) => setLang(ev.target.value)} dir="ltr" placeholder="en" />
          </div>
          <div className="w-full sm:w-64">
            <Input label={t.title} value={title} onChange={(ev) => setTitle(ev.target.value)} dir="auto" placeholder={t.defaultTitle} />
          </div>
        </MoreOptions>
      </Panel>

      <Panel className="space-y-4">
        <div className="flex flex-wrap items-end gap-4">
          <Segmented
            label={t.size}
            showLabel
            value={size}
            onChange={setSize}
            options={[
              { value: "responsive", label: t.responsive },
              { value: "fixed", label: t.fixed },
            ]}
          />
          {size === "responsive" ? (
            <>
              <div className="w-full sm:w-44">
                <Select
                  label={t.ratio}
                  value={ratio}
                  onChange={(v) => setRatio(v as Ratio)}
                  options={[
                    { value: "16/9", label: `16:9 ${t.widescreen}` },
                    { value: "4/3", label: "4:3" },
                    { value: "21/9", label: "21:9" },
                    { value: "1/1", label: `1:1 ${t.square}` },
                    { value: "9/16", label: `9:16 ${t.vertical}` },
                  ]}
                />
              </div>
              <div className="w-full sm:w-52">
                <Select
                  label={t.technique}
                  value={style}
                  onChange={(v) => setStyle(v as Style)}
                  options={[
                    { value: "aspect", label: t.aspectWrapper },
                    { value: "iframe", label: t.iframeOnly },
                    { value: "padding", label: t.paddingHack },
                  ]}
                />
              </div>
              <div className="w-full sm:w-32">
                <Input label={t.maxWidth} value={maxW} onChange={(ev) => setMaxW(ev.target.value.replace(/\D/g, ""))} dir="ltr" inputMode="numeric" placeholder="px" />
              </div>
            </>
          ) : (
            <>
              <div className="w-28">
                <Input label={t.width} value={w} onChange={(ev) => setW(ev.target.value.replace(/\D/g, ""))} dir="ltr" inputMode="numeric" />
              </div>
              <div className="w-28">
                <Input label={t.height} value={h} onChange={(ev) => setH(ev.target.value.replace(/\D/g, ""))} dir="ltr" inputMode="numeric" />
              </div>
            </>
          )}
          <div className="w-28">
            <Input label={t.radius} value={radius} onChange={(ev) => setRadius(ev.target.value.replace(/\D/g, ""))} dir="ltr" inputMode="numeric" />
          </div>
        </div>
        <div className="flex justify-center rounded-xl border border-dashed border-border bg-surface-section p-4">
          <div
            className={cn("relative grid w-full place-items-center overflow-hidden", PLAYER.frame)}
            style={
              size === "fixed"
                ? { maxWidth: Math.min(+w || 560, 640), aspectRatio: `${+w || 560}/${+h || 315}`, borderRadius: +radius || 0 }
                : { maxWidth: rw < rh ? 280 : +maxW ? Math.min(+maxW, 640) : 640, aspectRatio: `${rw}/${rh}`, borderRadius: +radius || 0 }
            }
            aria-hidden="true"
          >
            <span className={cn("grid h-12 w-16 place-items-center rounded-xl", PLAYER.button)}>
              <Play size={22} />
            </span>
            <span className="absolute bottom-2 start-3 font-mono text-[11px] opacity-70" dir="ltr">
              {size === "fixed" ? `${+w || 560} x ${+h || 315}` : ratio.replace("/", ":")}
              {s ? ` · ${fmt(t.from, { t: formatTime(s) })}` : ""}
            </span>
          </div>
        </div>
        <p className="text-center text-xs text-text-tertiary">{t.previewNote}</p>
      </Panel>

      {code ? (
        <>
          <Output value={code} c={c} label={t.embedCode} rows={7} filename="youtube-embed.html" />
          <div className="grid gap-4 lg:grid-cols-2">
            <Output value={src} c={c} label={t.embedUrl} rows={3} />
            {markdown && <Output value={markdown} c={c} label={t.markdown} rows={3} />}
          </div>
        </>
      ) : (
        <EmptyState icon={<Play size={20} aria-hidden="true" />} title={t.empty} compact />
      )}
    </div>
  );
}
