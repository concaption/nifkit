"use client";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Check, MoreOptions, fmt, type ToolProps } from "./kit";
import { Transform } from "./_text/Transform";
import { EMOJI, INVISIBLE, SPACES, straightDashes, straightEllipsis, straightQuotes } from "./_text/clean";

const OPTS = ["invisible", "spaces", "quotes", "collapse", "trim", "blank", "ellipsis", "lineEndings", "dashes", "joinLines", "html", "emoji", "nonAscii", "bullets"] as const;
type Opt = (typeof OPTS)[number];
const DEFAULT: Record<Opt, boolean> = { invisible: true, spaces: true, quotes: true, dashes: false, ellipsis: true, collapse: true, trim: true, blank: true, joinLines: false, html: false, emoji: false, nonAscii: false, bullets: false, lineEndings: true };

function clean(s: string, o: Record<Opt, boolean>) {
  let x = s;
  if (o.lineEndings) x = x.replace(/\r\n?/g, "\n");
  if (o.html) {
    const doc = new DOMParser().parseFromString(x, "text/html");
    doc.querySelectorAll("script,style,noscript,template").forEach((n) => n.remove());
    doc.querySelectorAll("br").forEach((n) => n.replaceWith("\n"));
    doc.querySelectorAll("p,div,li,h1,h2,h3,h4,h5,h6,tr,blockquote,pre").forEach((n) => n.after("\n"));
    x = doc.body.textContent ?? "";
  }
  if (o.invisible) x = x.replace(INVISIBLE, "");
  if (o.spaces) x = x.replace(SPACES, " ").replace(/\t/g, " ");
  if (o.quotes) x = straightQuotes(x);
  if (o.dashes) x = straightDashes(x);
  if (o.ellipsis) x = straightEllipsis(x);
  if (o.emoji) x = x.replace(EMOJI, "").replace(/️/g, "");
  if (o.nonAscii) x = x.normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^\x00-\x7F]/g, "");
  if (o.bullets) x = x.replace(/^[ \t]*(?:[•●○◦▪▫■□►▸‣⁃∙·*\-–—]|\d+[.)])[ \t]+/gm, "");
  if (o.collapse) x = x.replace(/[ \t]{2,}/g, " ");
  if (o.trim) x = x.split("\n").map((l) => l.trim()).join("\n");
  if (o.joinLines) x = x.split(/\n\s*\n/).map((p) => p.replace(/(\S)-\n(\S)/g, "$1$2").replace(/\s*\n\s*/g, " ")).join("\n\n");
  if (o.blank) x = x.replace(/\n[ \t]*\n(?:[ \t]*\n)+/g, "\n\n");
  return o.trim ? x.trim() : x;
}

export default function TextCleaner({ t, c }: ToolProps) {
  const [o, setO] = useState(DEFAULT);
  return (
    <Transform
      c={c}
      t={t}
      summary={(a, b) => fmt(t.summary, { n: Math.max(0, [...a].length - [...b].length).toLocaleString() })}
      example={"  “Smart quotes” and   extra   spaces…​\n\n\n\n•  A pasted bullet line  \n•  Another one with a soft-\nhyphen break  "}
      outName="clean.txt"
      controls={
        // The defaults handle most pastes, so every switch sits behind "More options".
        <MoreOptions c={c} className="w-full">
          <div className="grid w-full grid-cols-1 gap-x-6 sm:grid-cols-2 lg:grid-cols-3">
            {OPTS.map((k) => (
              <Check key={k} label={t[k]} v={o[k]} set={(v) => setO((p) => ({ ...p, [k]: v }))} />
            ))}
          </div>
          <Button type="button" size="sm" variant="ghost" onClick={() => setO(DEFAULT)}>
            {t.reset}
          </Button>
        </MoreOptions>
      }
      transform={(s) => clean(s, o)}
    />
  );
}
