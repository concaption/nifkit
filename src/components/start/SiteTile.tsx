"use client";
// A bookmark's thumbnail. By default a coloured monogram drawn locally (no network request).
// With "Show site icons" on, it loads https://<host>/favicon.ico straight from the site itself,
// never through a third-party favicon service, and falls back to the monogram if that fails.
import { useState } from "react";
import { cn } from "@/lib/utils";
import { hostOf } from "@/lib/bookmarks";

const HUES = [12, 28, 45, 95, 150, 175, 200, 220, 255, 280, 310, 340];
function hash(s: string) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h);
}

export function monogram(title: string, url: string) {
  const host = hostOf(url);
  const base = (title || host).trim();
  const ch = Array.from(base.replace(/^(https?:\/\/)?(www\.)?/i, ""))[0] || "?";
  return { ch: ch.toUpperCase(), hue: HUES[hash(host) % HUES.length] };
}

export default function SiteTile({ title, url, icons, className }: { title: string; url: string; icons: boolean; className?: string }) {
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const { ch, hue } = monogram(title, url);
  let favicon = "";
  if (icons && !failed) {
    try {
      const u = new URL(url);
      if (u.protocol === "https:" || u.protocol === "http:") favicon = `${u.origin}/favicon.ico`;
    } catch {}
  }
  const on = loaded && !!favicon;
  return (
    <span
      aria-hidden="true"
      className={cn("relative grid h-9 w-9 shrink-0 place-items-center overflow-hidden rounded-[10px] text-[15px] font-semibold text-white", on && "border border-border bg-white", className)}
      style={on ? undefined : { background: `linear-gradient(135deg, hsl(${hue} 68% 50%), hsl(${(hue + 25) % 360} 70% 40%))` }}
    >
      {!on && ch}
      {favicon && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={favicon}
          alt=""
          loading="lazy"
          decoding="async"
          width={22}
          height={22}
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          onLoad={(e) => (e.currentTarget.naturalWidth < 2 ? setFailed(true) : setLoaded(true))}
          className={cn("absolute inset-0 m-auto h-[62%] w-[62%] object-contain", !loaded && "opacity-0")}
        />
      )}
    </span>
  );
}
