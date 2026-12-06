"use client";
// Platform font generator (Instagram, TikTok, Discord): the fancy-text styles from the social pack, with a length
// counter against the chosen field's limit and platform notes. Discord also gets its Markdown formatting.
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Textarea } from "@/components/ui/Textarea";
import { ChipGroup, CopyButton, Panel, fmt, type ToolProps } from "../kit";
import { STYLES, type StyleId } from "../_social/unicode";
import { measure } from "../_social/text";
import { cn } from "@/lib/utils";

export type PlatformId = "instagram" | "tiktok" | "discord";
type Field = { id: string; key: string; limit: number };

const FIELDS: Record<PlatformId, Field[]> = {
  // Limits as in the social pack's character counter (src/tools/_social/text.ts).
  instagram: [
    { id: "bio", key: "fBio", limit: 150 },
    { id: "caption", key: "fCaption", limit: 2200 },
  ],
  tiktok: [
    { id: "bio", key: "fBio", limit: 80 },
    { id: "caption", key: "fCaption", limit: 4000 },
  ],
  discord: [
    { id: "message", key: "fMessage", limit: 2000 },
    { id: "nitro", key: "fNitro", limit: 4000 },
    { id: "nick", key: "fNick", limit: 32 },
    { id: "about", key: "fAbout", limit: 190 },
  ],
};

const STYLE_SETS: Record<PlatformId, StyleId[]> = {
  instagram: ["boldItalic", "script", "boldScript", "sansBold", "sansItalic", "smallCaps", "doubleStruck", "fraktur", "monospace", "circled", "negCircled", "fullwidth", "bold", "italic", "sans", "underline", "strike", "superscript"],
  tiktok: ["sansBold", "boldScript", "script", "smallCaps", "boldItalic", "doubleStruck", "monospace", "fraktur", "boldFraktur", "negSquared", "squared", "circled", "fullwidth", "upsideDown", "bold", "sansItalic", "strike", "wavy"],
  discord: ["bold", "italic", "boldItalic", "sansBold", "script", "boldScript", "fraktur", "doubleStruck", "monospace", "smallCaps", "circled", "negCircled", "squared", "fullwidth", "superscript", "upsideDown", "strike", "underline"],
};

/** Discord Markdown wrappers (rendered by Discord, not Unicode). */
const DISCORD_MD: { key: string; wrap: (s: string) => string }[] = [
  { key: "mdBold", wrap: (s) => `**${s}**` },
  { key: "mdItalic", wrap: (s) => `*${s}*` },
  { key: "mdUnderline", wrap: (s) => `__${s}__` },
  { key: "mdStrike", wrap: (s) => `~~${s}~~` },
  { key: "mdSpoiler", wrap: (s) => `||${s}||` },
  { key: "mdCode", wrap: (s) => "`" + s + "`" },
  { key: "mdHeading", wrap: (s) => s.split("\n").map((l) => `# ${l}`).join("\n") },
  { key: "mdSubtext", wrap: (s) => s.split("\n").map((l) => `-# ${l}`).join("\n") },
  { key: "mdQuote", wrap: (s) => s.split("\n").map((l) => `> ${l}`).join("\n") },
  { key: "mdBlock", wrap: (s) => "```\n" + s + "\n```" },
];

export default function PlatformFonts({ t, c, platform }: ToolProps & { platform: PlatformId }) {
  const fields = FIELDS[platform];
  const [text, setText] = useState(t.sample ?? "");
  const [field, setField] = useState(fields[0].id);
  const [tab, setTab] = useState<"fonts" | "markdown">("fonts");
  const f = fields.find((x) => x.id === field) ?? fields[0];

  const rows = useMemo(() => {
    if (tab === "markdown") return DISCORD_MD.map((m) => ({ id: m.key, label: t[m.key] ?? m.key, out: m.wrap(text) }));
    return STYLE_SETS[platform].map((id) => ({ id, label: t["s_" + id] ?? id, out: STYLES[id](text) }));
  }, [tab, text, platform, t]);

  const plainLen = measure(text, "codepoints");

  return (
    <div className="space-y-4">
      <Panel className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <label htmlFor={`pf-${platform}`} className="text-sm font-medium text-text-primary">
            {t.inputLabel}
          </label>
          <Button size="sm" variant="ghost" disabled={!text} onClick={() => setText("")}>
            {c.clear}
          </Button>
        </div>
        <Textarea id={`pf-${platform}`} value={text} onChange={(e) => setText(e.target.value)} rows={3} dir="auto" placeholder={t.placeholder} />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <ChipGroup size="sm" label={t.field} showLabel="inline" value={field} onChange={setField} options={fields.map((x) => ({ value: x.id, label: fmt(t[x.key], { n: x.limit }) }))} />
          <span className={cn("text-xs tabular-nums", plainLen > f.limit ? "text-semantic-error" : "text-text-tertiary")} dir="ltr" aria-live="polite">
            {plainLen} / {f.limit}
          </span>
        </div>
        {platform === "discord" && (
          <ChipGroup
            size="sm"
            label={t.kind}
            showLabel="inline"
            value={tab}
            onChange={setTab}
            options={[
              { value: "fonts", label: t.kindFonts },
              { value: "markdown", label: t.kindMd },
            ]}
          />
        )}
      </Panel>

      <ul className="grid gap-2 lg:grid-cols-2">
        {rows.map((r) => {
          const n = measure(r.out, "codepoints");
          const over = n > f.limit;
          return (
            <li key={r.id} className="flex min-w-0 items-center gap-3 panel py-3">
              <div className="min-w-0 flex-1">
                <p className="flex items-center justify-between gap-2 text-xs font-medium text-text-tertiary">
                  <span>{r.label}</span>
                  <span className={cn("tabular-nums", over ? "text-semantic-error" : "")} dir="ltr" title={over ? fmt(t.over, { n: n - f.limit }) : undefined}>
                    {n}/{f.limit}
                  </span>
                </p>
                <p className={cn("mt-0.5 whitespace-pre-wrap break-words leading-snug text-text-primary", tab === "markdown" ? "font-mono text-sm" : "text-lg")} dir="auto">
                  {r.out || " "}
                </p>
              </div>
              <CopyButton text={r.out} c={c} />
            </li>
          );
        })}
      </ul>

      <Panel className="space-y-1.5">
        <h2 className="text-sm font-semibold text-text-primary">{t.notesTitle}</h2>
        <ul className="list-disc space-y-1 ps-5 text-sm text-text-secondary">
          {[t.n1, t.n2, t.n3, t.n4].filter(Boolean).map((x, i) => (
            <li key={i}>{x}</li>
          ))}
        </ul>
      </Panel>
    </div>
  );
}
