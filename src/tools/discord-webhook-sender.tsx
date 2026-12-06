"use client";
// Discord webhook sender: compose a message with embeds, preview it, send, edit or delete it. Webhook URLs are secrets
// kept in the key vault (entries "discord:<label>"). Research and spec: memory/discovery/tool-research/discord-webhook-sender.md.
import { useMemo, useRef, useState } from "react";
import { Plus, Send, Trash2 } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Textarea } from "@/components/ui/Textarea";
import { Check, ColorField, CopyButton, fmt, MoreOptions, Presets, type ToolProps, usePresets } from "./kit";
import { useVault } from "./kit-vault";
import { entryId } from "@/lib/key-vault";
import { clean, edit, hexToInt, inspect, intToHex, LIMITS, parsePayload, remove, send, validate, type Embed, type Payload } from "./_tk-byok/discord";
import { Markdown } from "./_tk-byok/Markdown";
import { byokErrorText, KeyGate } from "./_tk-byok/ui";

type Draft = Embed & { colorHex: string; now: boolean };
type SentRow = { id: string; hook: string; at: number; preview: string; threadId?: string };
const NEW = "__new";
const blankEmbed = (): Draft => ({ title: "", description: "", url: "", colorHex: "#5865f2", now: false, fields: [], author: { name: "" }, image: { url: "" }, thumbnail: { url: "" }, footer: { text: "" } });
const toEmbed = (d: Draft): Embed => ({ ...d, color: hexToInt(d.colorHex) ?? undefined, timestamp: d.now ? new Date().toISOString() : undefined });
const fromEmbed = (e: Embed): Draft => ({ ...blankEmbed(), ...e, colorHex: intToHex(e.color) || "#5865f2", now: !!e.timestamp, fields: e.fields ?? [], author: { name: "", ...e.author }, image: { url: "", ...e.image }, thumbnail: { url: "", ...e.thumbnail }, footer: { text: "", ...e.footer } });

export default function DiscordWebhookSender({ t, c }: ToolProps) {
  const v = useVault();
  const hooks = useMemo(() => v.list.filter((m) => m.id.startsWith("discord:")), [v.list]);
  const [pick, setPick] = useState<string>("");
  const hook = pick && (pick === NEW || hooks.some((h) => h.id === pick)) ? pick : (hooks[0]?.id ?? NEW);
  const [label, setLabel] = useState("");
  const newEntry = entryId("discord", label.trim() || "webhook");

  const [content, setContent] = useState(t.sampleContent);
  const [username, setUsername] = useState("");
  const [avatar, setAvatar] = useState("");
  const [embeds, setEmbeds] = useState<Draft[]>([]);
  const [threadId, setThreadId] = useState("");
  const [threadName, setThreadName] = useState("");
  const [mentions, setMentions] = useState(false);
  const [suppress, setSuppress] = useState(false);
  const [tts, setTts] = useState(false);
  const [files, setFiles] = useState<File[]>([]);
  const [json, setJson] = useState("");
  const [editing, setEditing] = useState<SentRow | null>(null);
  const [sent, setSent] = useState<SentRow[]>([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const fileIn = useRef<HTMLInputElement>(null);

  const presets = usePresets(
    [
      { id: "plain", label: t.prePlain, values: { content: t.sampleContent, embeds: [] as Draft[] } },
      { id: "announce", label: t.preAnnounce, values: { content: "", embeds: [{ ...blankEmbed(), title: t.annTitle, description: t.annDesc, colorHex: "#5865f2" }] } },
      { id: "release", label: t.preRelease, values: { content: "", embeds: [{ ...blankEmbed(), title: t.relTitle, description: t.relDesc, colorHex: "#57f287", now: true, fields: [{ name: t.relF1, value: t.relV1 }, { name: t.relF2, value: t.relV2 }] }] } },
      { id: "alert", label: t.preAlert, values: { content: "", embeds: [{ ...blankEmbed(), title: t.alertTitle, description: t.alertDesc, colorHex: "#ed4245", now: true, fields: [{ name: t.alertF1, value: "api", inline: true }, { name: t.alertF2, value: t.alertV2, inline: true }] }] } },
    ],
    { content: [content, setContent], embeds: [embeds, setEmbeds] },
    { url: false },
  );

  const payload: Payload = clean({ content, username, avatar_url: avatar, tts, embeds: embeds.map(toEmbed), flags: suppress ? 4 : undefined, thread_name: threadName }, mentions);
  const problems = validate(payload, files.length);
  const tooBig = files.filter((f) => f.size > LIMITS.fileBytes);
  const ready = hook !== NEW && v.has(hook) && !problems.length && !tooBig.length;
  const probText = (p: (typeof problems)[number]) => fmt(t["prob_" + p.kind], { field: p.path, limit: p.limit ?? "" });

  function upd(i: number, patch: Partial<Draft>) {
    setEmbeds((e) => e.map((x, k) => (k === i ? { ...x, ...patch } : x)));
  }
  async function go() {
    if (!ready || busy) return;
    setBusy(true);
    setMsg(null);
    try {
      if (editing) {
        await edit(editing.hook, editing.id, payload, { files, threadId: editing.threadId });
        setSent((s) => s.map((x) => (x.id === editing.id ? { ...x, preview: content.slice(0, 80) || embeds[0]?.title || t.embed } : x)));
        setMsg({ ok: true, text: t.edited });
        setEditing(null);
      } else {
        const r = await send(hook, payload, { files, threadId: threadId.trim() || undefined });
        setSent((s) => [{ id: r.id, hook, at: Date.now(), preview: content.slice(0, 80) || embeds[0]?.title || t.embed, threadId: threadId.trim() || undefined }, ...s].slice(0, 20));
        setMsg({ ok: true, text: fmt(t.sentOk, { id: r.id }) });
      }
      setFiles([]);
    } catch (e) {
      setMsg({ ok: false, text: byokErrorText(e, c, "discord", { badKey: t.errHook, quota: fmt(t.errRate, { msg: (e as Error).message }) }) ?? t.errOther });
    } finally {
      setBusy(false);
    }
  }
  async function del(r: SentRow) {
    try {
      await remove(r.hook, r.id, r.threadId);
      setSent((s) => s.filter((x) => x.id !== r.id));
      if (editing?.id === r.id) setEditing(null);
    } catch (e) {
      setMsg({ ok: false, text: byokErrorText(e, c, "discord") ?? t.errOther });
    }
  }
  function importJson() {
    try {
      const p = parsePayload(json);
      setContent(p.content ?? "");
      setUsername(p.username ?? "");
      setAvatar(p.avatar_url ?? "");
      setTts(!!p.tts);
      setThreadName(p.thread_name ?? "");
      setEmbeds((p.embeds ?? []).slice(0, LIMITS.embeds).map(fromEmbed));
      setMsg({ ok: true, text: t.imported });
    } catch {
      setMsg({ ok: false, text: t.badJson });
    }
  }

  return (
    <div className="space-y-4">
      <section className="panel space-y-3">
        {hooks.length > 0 && (
          <Select label={t.webhook} value={hook} onChange={setPick} searchable={false} options={[...hooks.map((h) => ({ value: h.id, label: h.label || h.id.slice(8), description: `...${h.hint ?? ""}` })), { value: NEW, label: t.addHook }]} />
        )}
        {hook === NEW ? (
          <>
            <Input label={t.hookLabel} dir="auto" value={label} onChange={(e) => setLabel(e.target.value)} placeholder={t.hookLabelPh} />
            <KeyGate
              key={newEntry}
              c={c}
              providers={["discord"]}
              value="discord"
              entry={newEntry}
              intro={<p className="text-xs text-text-tertiary">{t.hookIntro}</p>}
              verify={async (_p, secret) => {
                await inspect(secret);
              }}
            />
          </>
        ) : (
          <KeyGate key={hook} c={c} providers={["discord"]} value="discord" entry={hook} />
        )}
      </section>

      <Presets ctl={presets} c={c} />
      <form
        className="panel space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          go();
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
            e.preventDefault();
            go();
          }
        }}
      >
        <Textarea label={t.content} rows={4} dir="auto" value={content} onChange={(e) => setContent(e.target.value)} placeholder={t.contentPh} />
        <p className={`text-xs tabular-nums ${content.length > LIMITS.content ? "text-semantic-error" : "text-text-tertiary"}`}>{fmt(t.chars, { n: content.length, max: LIMITS.content })}</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <Input label={t.username} dir="auto" value={username} onChange={(e) => setUsername(e.target.value)} placeholder={t.usernamePh} maxLength={LIMITS.username} />
          <Input label={t.avatar} dir="ltr" type="url" value={avatar} onChange={(e) => setAvatar(e.target.value)} placeholder="https://..." />
        </div>

        {embeds.map((e, i) => (
          <fieldset key={i} className="space-y-3 rounded-2xl border border-border p-3" style={{ borderInlineStartWidth: 4, borderInlineStartColor: hexToInt(e.colorHex) != null ? e.colorHex : undefined }}>
            <legend className="flex items-center gap-2 px-1 text-xs font-semibold text-text-secondary">
              {fmt(t.embedN, { n: i + 1 })}
              <IconButton size="sm" label={t.removeEmbed} onClick={() => setEmbeds((x) => x.filter((_, k) => k !== i))}>
                <Trash2 size={13} aria-hidden="true" />
              </IconButton>
            </legend>
            <div className="grid gap-3 sm:grid-cols-[1fr_13rem]">
              <Input label={t.eTitle} dir="auto" value={e.title} onChange={(x) => upd(i, { title: x.target.value })} />
              <ColorField size="compact" label={t.eColor} value={hexToInt(e.colorHex) != null ? (e.colorHex.startsWith("#") ? e.colorHex : "#" + e.colorHex) : "#5865f2"} onChange={(x) => upd(i, { colorHex: x })} />
            </div>
            <Textarea label={t.eDesc} rows={3} dir="auto" value={e.description} onChange={(x) => upd(i, { description: x.target.value })} />
            <MoreOptions c={c}>
              <div className="grid gap-3 sm:grid-cols-2">
                <Input label={t.eUrl} dir="ltr" type="url" value={e.url} onChange={(x) => upd(i, { url: x.target.value })} />
                <Input label={t.eAuthor} dir="auto" value={e.author?.name ?? ""} onChange={(x) => upd(i, { author: { ...e.author, name: x.target.value } })} />
                <Input label={t.eImage} dir="ltr" type="url" value={e.image?.url ?? ""} onChange={(x) => upd(i, { image: { url: x.target.value } })} />
                <Input label={t.eThumb} dir="ltr" type="url" value={e.thumbnail?.url ?? ""} onChange={(x) => upd(i, { thumbnail: { url: x.target.value } })} />
                <Input label={t.eFooter} dir="auto" value={e.footer?.text ?? ""} onChange={(x) => upd(i, { footer: { ...e.footer, text: x.target.value } })} />
                <div className="flex items-end pb-2">
                  <Check label={t.eNow} v={e.now} set={(b) => upd(i, { now: b })} />
                </div>
              </div>
            </MoreOptions>
            {(e.fields ?? []).map((f, j) => (
              <div key={j} className="grid items-end gap-2 sm:grid-cols-[1fr_2fr_auto_auto]">
                <Input label={t.fName} dir="auto" value={f.name} onChange={(x) => upd(i, { fields: e.fields!.map((y, k) => (k === j ? { ...y, name: x.target.value } : y)) })} />
                <Input label={t.fValue} dir="auto" value={f.value} onChange={(x) => upd(i, { fields: e.fields!.map((y, k) => (k === j ? { ...y, value: x.target.value } : y)) })} />
                <div className="pb-2">
                  <Check label={t.fInline} v={!!f.inline} set={(b) => upd(i, { fields: e.fields!.map((y, k) => (k === j ? { ...y, inline: b } : y)) })} />
                </div>
                <IconButton size="sm" label={t.removeField} onClick={() => upd(i, { fields: e.fields!.filter((_, k) => k !== j) })}>
                  <Trash2 size={13} aria-hidden="true" />
                </IconButton>
              </div>
            ))}
            {(e.fields?.length ?? 0) < LIMITS.fields && (
              <Button type="button" size="sm" variant="ghost" className="gap-1.5" onClick={() => upd(i, { fields: [...(e.fields ?? []), { name: "", value: "" }] })}>
                <Plus size={13} aria-hidden="true" />
                {t.addField}
              </Button>
            )}
          </fieldset>
        ))}
        {embeds.length < LIMITS.embeds && (
          <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={() => setEmbeds((x) => [...x, blankEmbed()])}>
            <Plus size={14} aria-hidden="true" />
            {t.addEmbed}
          </Button>
        )}

        <MoreOptions c={c}>
          <div className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <Input label={t.threadId} dir="ltr" inputMode="numeric" value={threadId} onChange={(e) => setThreadId(e.target.value.replace(/\D/g, ""))} placeholder={t.threadIdPh} />
              <Input label={t.threadName} dir="auto" value={threadName} onChange={(e) => setThreadName(e.target.value)} placeholder={t.threadNamePh} />
            </div>
            <div className="flex flex-wrap gap-x-5 gap-y-2">
              <Check label={t.mentions} v={mentions} set={setMentions} />
              <Check label={t.suppress} v={suppress} set={setSuppress} />
              <Check label={t.tts} v={tts} set={setTts} />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" size="sm" variant="ghost" onClick={() => fileIn.current?.click()}>
                {t.attach}
              </Button>
              {files.map((f, i) => (
                <span key={i} className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs ${f.size > LIMITS.fileBytes ? "border-semantic-error text-semantic-error" : "border-border text-text-secondary"}`}>
                  <span dir="auto">{f.name}</span>
                  <button type="button" aria-label={fmt(t.removeFile, { name: f.name })} onClick={() => setFiles((x) => x.filter((_, k) => k !== i))}>
                    ×
                  </button>
                </span>
              ))}
              <input ref={fileIn} type="file" multiple hidden onChange={(e) => (setFiles((x) => [...x, ...Array.from(e.target.files ?? [])].slice(0, LIMITS.files)), (e.target.value = ""))} />
            </div>
            {tooBig.length > 0 && <p className="text-xs text-semantic-error">{t.fileTooBig}</p>}
            <Textarea label={t.json} rows={3} dir="ltr" value={json} onChange={(e) => setJson(e.target.value)} placeholder='{"content":"Hello","embeds":[{"title":"Hi"}]}' />
            <div className="flex flex-wrap gap-2">
              <Button type="button" size="sm" variant="secondary" disabled={!json.trim()} onClick={importJson}>
                {t.importJson}
              </Button>
              <CopyButton text={JSON.stringify(payload, null, 2)} c={c} label={t.copyJson} />
            </div>
          </div>
        </MoreOptions>

        {problems.length > 0 && (
          <ul className="list-inside list-disc text-xs text-semantic-error">
            {problems.map((p, i) => (
              <li key={i}>{probText(p)}</li>
            ))}
          </ul>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <Button type="submit" variant="primary" className="gap-1.5" isLoading={busy} disabled={!ready || busy}>
            <Send size={15} aria-hidden="true" />
            {editing ? t.saveEdit : t.send}
          </Button>
          {editing && (
            <Button type="button" variant="ghost" onClick={() => setEditing(null)}>
              {t.cancelEdit}
            </Button>
          )}
          <span className="text-xs text-text-tertiary">{t.shortcut}</span>
        </div>
        {msg && (
          <p role={msg.ok ? "status" : "alert"} className={`text-sm ${msg.ok ? "text-semantic-success" : "text-semantic-error"}`}>
            {msg.text}
          </p>
        )}
      </form>

      <section className="panel space-y-2" aria-label={t.preview}>
        <p className="text-xs font-semibold text-text-tertiary">{t.preview}</p>
        <div className="flex gap-3 rounded-xl bg-[#313338] p-3 text-[#dbdee1]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {avatar ? <img src={avatar} alt="" className="h-10 w-10 shrink-0 rounded-full object-cover" referrerPolicy="no-referrer" /> : <div className="h-10 w-10 shrink-0 rounded-full bg-[#5865f2]" aria-hidden="true" />}
          <div className="min-w-0 flex-1 space-y-1">
            <p className="text-sm font-semibold text-white" dir="auto">
              {username || hooks.find((h) => h.id === hook)?.label || t.bot}
              <span className="ms-1.5 rounded bg-[#5865f2] px-1 text-[10px] font-semibold text-white">APP</span>
            </p>
            {content && (
              <div className="discord-prose text-sm [&_a]:text-[#00a8fc] [&_code]:bg-[#2b2d31]" dir="auto">
                <Markdown text={content} c={c} />
              </div>
            )}
            {!suppress &&
              embeds.map((e, i) => (
                <div key={i} className="max-w-lg rounded bg-[#2b2d31] p-3 text-sm" style={{ borderInlineStart: `4px solid ${hexToInt(e.colorHex) != null ? e.colorHex : "#1e1f22"}` }}>
                  {e.author?.name && <p className="mb-1 text-xs font-semibold text-white">{e.author.name}</p>}
                  {e.title && <p className={`font-semibold ${e.url ? "text-[#00a8fc]" : "text-white"}`}>{e.title}</p>}
                  {e.description && (
                    <div className="mt-1 [&_a]:text-[#00a8fc]" dir="auto">
                      <Markdown text={e.description} c={c} />
                    </div>
                  )}
                  {!!e.fields?.length && (
                    <div className="mt-2 grid grid-cols-3 gap-2">
                      {e.fields.map((f, j) => (
                        <div key={j} className={f.inline ? "" : "col-span-3"}>
                          <p className="text-xs font-semibold text-white">{f.name}</p>
                          <p className="text-xs">{f.value}</p>
                        </div>
                      ))}
                    </div>
                  )}
                  {(e.footer?.text || e.now) && <p className="mt-2 text-[11px] text-[#949ba4]">{[e.footer?.text, e.now ? t.today : ""].filter(Boolean).join(" · ")}</p>}
                </div>
              ))}
            {files.length > 0 && <p className="text-xs text-[#949ba4]">{fmt(t.filesN, { n: files.length })}</p>}
          </div>
        </div>
        <p className="text-[11px] text-text-tertiary">{t.previewNote}</p>
      </section>

      {sent.length > 0 && (
        <section className="panel space-y-2">
          <p className="text-xs font-semibold text-text-tertiary">{t.sentList}</p>
          <ul className="divide-y divide-border">
            {sent.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-2 py-2 text-sm">
                <span className="min-w-0 flex-1 truncate" dir="auto">
                  {r.preview}
                </span>
                <span className="font-mono text-xs text-text-tertiary" dir="ltr">
                  {r.id}
                </span>
                <Button type="button" size="sm" variant="ghost" onClick={() => (setEditing(r), setMsg({ ok: true, text: t.editingNow }))}>
                  {t.edit}
                </Button>
                <Button type="button" size="sm" variant="ghost" className="gap-1" onClick={() => del(r)}>
                  <Trash2 size={13} aria-hidden="true" />
                  {t.del}
                </Button>
              </li>
            ))}
          </ul>
        </section>
      )}
      <p className="text-xs text-text-tertiary">{t.privacy}</p>
    </div>
  );
}
