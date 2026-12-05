"use client";
import { useMemo, useState } from "react";
import { ExternalLink } from "@/components/icons";
import { Input } from "@/components/ui/Input";
import { Textarea } from "@/components/ui/Textarea";
import { Check, CopyButton, MoreOptions, Output, Panel, PaneHeader, Segmented, type ToolProps } from "./kit";

type Net = { id: string; name: string; color: string; build: (v: Vals) => string | null };
type Vals = { url: string; title: string; text: string; tags: string[]; via: string; image: string; subject: string };

const e = encodeURIComponent;
const q = (o: Record<string, string | undefined>) =>
  Object.entries(o)
    .filter(([, v]) => v)
    .map(([k, v]) => `${k}=${e(v!)}`)
    .join("&");

const NETS: Net[] = [
  { id: "x", name: "X (Twitter)", color: "#000000", build: (v) => `https://x.com/intent/post?${q({ url: v.url, text: v.text || v.title, hashtags: v.tags.join(","), via: v.via })}` },
  { id: "linkedin", name: "LinkedIn", color: "#0A66C2", build: (v) => `https://www.linkedin.com/sharing/share-offsite/?${q({ url: v.url })}` },
  { id: "facebook", name: "Facebook", color: "#1877F2", build: (v) => `https://www.facebook.com/sharer/sharer.php?${q({ u: v.url })}` },
  { id: "reddit", name: "Reddit", color: "#FF4500", build: (v) => `https://www.reddit.com/submit?${q({ url: v.url, title: v.title || v.text })}` },
  { id: "whatsapp", name: "WhatsApp", color: "#25D366", build: (v) => `https://wa.me/?${q({ text: [v.text || v.title, v.url].filter(Boolean).join(" ") })}` },
  { id: "telegram", name: "Telegram", color: "#26A5E4", build: (v) => `https://t.me/share/url?${q({ url: v.url, text: v.text || v.title })}` },
  { id: "email", name: "Email", color: "#475569", build: (v) => `mailto:?${q({ subject: v.subject || v.title, body: [v.text, v.url].filter(Boolean).join("\n\n") }).replace(/\+/g, "%20")}` },
  { id: "pinterest", name: "Pinterest", color: "#E60023", build: (v) => `https://pinterest.com/pin/create/button/?${q({ url: v.url, media: v.image, description: v.text || v.title })}` },
  { id: "bluesky", name: "Bluesky", color: "#1185FE", build: (v) => `https://bsky.app/intent/compose?${q({ text: [v.text || v.title, v.url, v.tags.map((t) => `#${t}`).join(" ")].filter(Boolean).join(" ") })}` },
  { id: "threads", name: "Threads", color: "#000000", build: (v) => `https://www.threads.net/intent/post?${q({ text: [v.text || v.title, v.url].filter(Boolean).join(" ") })}` },
  { id: "mastodon", name: "Mastodon", color: "#6364FF", build: (v) => `https://mastodonshare.com/?${q({ text: v.text || v.title, url: v.url })}` },
  { id: "hn", name: "Hacker News", color: "#FF6600", build: (v) => `https://news.ycombinator.com/submitlink?${q({ u: v.url, t: v.title || v.text })}` },
  { id: "tumblr", name: "Tumblr", color: "#36465D", build: (v) => `https://www.tumblr.com/widgets/share/tool?${q({ canonicalUrl: v.url, title: v.title, caption: v.text, tags: v.tags.join(",") })}` },
  { id: "pocket", name: "Pocket", color: "#EF3F56", build: (v) => `https://getpocket.com/save?${q({ url: v.url, title: v.title })}` },
  { id: "sms", name: "SMS", color: "#16A34A", build: (v) => `sms:?&body=${e([v.text || v.title, v.url].filter(Boolean).join(" "))}` },
];

const escAttr = (s: string) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

export default function ShareLinkGenerator({ t, c }: ToolProps) {
  const [url, setUrl] = useState("https://example.com/blog/my-article");
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  const [tags, setTags] = useState("");
  const [via, setVia] = useState("");
  const [image, setImage] = useState("");
  const [subject, setSubject] = useState("");
  const [on, setOn] = useState<Set<string>>(new Set(["x", "linkedin", "facebook", "reddit", "whatsapp", "telegram", "email", "pinterest"]));
  const [look, setLook] = useState<"filled" | "outline" | "text">("filled");
  const [newTab, setNewTab] = useState(true);

  const validUrl = (() => {
    try {
      const u = new URL(url.trim());
      return /^https?:$/.test(u.protocol);
    } catch {
      return false;
    }
  })();
  const vals: Vals = {
    url: url.trim(),
    title: title.trim(),
    text: text.trim(),
    tags: tags.split(/[\s,]+/).map((x) => x.replace(/^#/, "")).filter(Boolean),
    via: via.trim().replace(/^@/, ""),
    image: image.trim(),
    subject: subject.trim(),
  };
  const links = NETS.map((n) => ({ ...n, href: url.trim() ? n.build(vals) : null }));
  const active = links.filter((l) => on.has(l.id) && l.href);

  const html = useMemo(() => {
    if (!active.length) return "";
    const style = (col: string) =>
      look === "filled"
        ? `display:inline-block;margin:4px;padding:8px 14px;border-radius:8px;background:${col};color:#fff;font:600 14px/1 system-ui,sans-serif;text-decoration:none`
        : look === "outline"
          ? `display:inline-block;margin:4px;padding:7px 13px;border-radius:8px;border:1px solid ${col};color:${col};font:600 14px/1 system-ui,sans-serif;text-decoration:none`
          : `margin:0 8px 0 0;color:${col};font:600 14px system-ui,sans-serif`;
    const target = newTab ? ` target="_blank" rel="noopener noreferrer"` : "";
    return `<div class="share-links">\n${active.map((l) => `  <a href="${escAttr(l.href!)}"${l.id === "email" || l.id === "sms" ? "" : target} style="${style(l.color)}">${escAttr(l.name)}</a>`).join("\n")}\n</div>`;
  }, [active, look, newTab]);
  const plain = active.map((l) => `${l.name}: ${l.href}`).join("\n");
  const md = active.map((l) => `[${l.name}](${l.href})`).join(" | ");

  const toggle = (id: string, v: boolean) => {
    const n = new Set(on);
    if (v) n.add(id);
    else n.delete(id);
    setOn(n);
  };

  return (
    <div className="space-y-4">
      <Panel className="space-y-4">
        <Input label={t.url} type="url" value={url} onChange={(ev) => setUrl(ev.target.value)} dir="ltr" placeholder="https://" error={url.trim() && !validUrl ? t.badUrl : undefined} />
        <div className="grid gap-4 sm:grid-cols-2">
          <Input label={t.title} value={title} onChange={(ev) => setTitle(ev.target.value)} dir="auto" />
          <Input label={t.hashtags} value={tags} onChange={(ev) => setTags(ev.target.value)} dir="auto" placeholder="automation, nocode" />
        </div>
        <Textarea label={t.text} value={text} onChange={(ev) => setText(ev.target.value)} rows={2} dir="auto" />
        <MoreOptions c={c}>
          <div className="w-full sm:w-48">
            <Input label={t.via} value={via} onChange={(ev) => setVia(ev.target.value)} dir="ltr" placeholder="@handle" />
          </div>
          <div className="w-full sm:w-72">
            <Input label={t.image} value={image} onChange={(ev) => setImage(ev.target.value)} dir="ltr" placeholder="https://.../cover.jpg" />
          </div>
          <div className="w-full sm:w-64">
            <Input label={t.subject} value={subject} onChange={(ev) => setSubject(ev.target.value)} dir="auto" />
          </div>
        </MoreOptions>
        <p className="text-xs text-text-tertiary">{t.supportNote}</p>
      </Panel>
      <Panel className="space-y-2">
        <PaneHeader label={t.links}>
          <CopyButton text={plain} c={c} />
        </PaneHeader>
        <ul className="divide-y divide-border">
          {links.map((l) => (
            <li key={l.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
              <div className="w-40 shrink-0">
                <Check label={<span className="inline-flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full" style={{ background: l.color }} />{l.id === "email" ? t.email : l.id === "sms" ? t.sms : l.name}</span>} v={on.has(l.id)} set={(v) => toggle(l.id, v)} />
              </div>
              <code className="min-w-0 flex-1 basis-60 truncate font-mono text-[12px] text-text-secondary" dir="ltr" title={l.href ?? ""}>
                {l.href ?? "-"}
              </code>
              {l.href && (
                <span className="flex items-center gap-1">
                  <a href={l.href} target="_blank" rel="noopener noreferrer" aria-label={`${t.open} ${l.name}`} className="grid h-8 w-8 place-items-center rounded-lg text-text-tertiary hover:bg-surface-section hover:text-text-primary">
                    <ExternalLink size={15} aria-hidden="true" />
                  </a>
                  <CopyButton text={l.href} c={c} variant="ghost" />
                </span>
              )}
            </li>
          ))}
        </ul>
      </Panel>
      {active.length > 0 && (
        <Panel className="space-y-4">
          <div className="flex flex-wrap items-end gap-4">
            <Segmented
              label={t.buttonStyle}
              showLabel
              value={look}
              onChange={setLook}
              options={[
                { value: "filled", label: t.filled },
                { value: "outline", label: t.outline },
                { value: "text", label: t.textLinks },
              ]}
            />
            <Check label={t.newTab} v={newTab} set={setNewTab} />
          </div>
          <div className="rounded-xl border border-border bg-white p-3" dangerouslySetInnerHTML={{ __html: html }} />
          <div className="grid gap-4 lg:grid-cols-2">
            <Output value={html} c={c} label={t.htmlButtons} rows={8} filename="share-buttons.html" />
            <Output value={md} c={c} label="Markdown" rows={8} />
          </div>
        </Panel>
      )}
    </div>
  );
}
