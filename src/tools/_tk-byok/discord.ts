// Discord webhook messages: build, validate against Discord's limits, send, edit and delete. The webhook URL is the
// secret and lives in the key vault as entry "discord:<label>"; vaultFetch builds the request URL from it and refuses
// anything that is not a discord.com webhook. Node-tested with mocked fetch (t/discord.test.mjs).
import { DISCORD_WEBHOOK_RE, vaultFetch } from "@/lib/key-vault";
import { LlmError } from "./llm";
import { httpError, netError } from "./http";

export type EmbedField = { name: string; value: string; inline?: boolean };
export type Embed = { title?: string; description?: string; url?: string; color?: number; author?: { name: string; url?: string; icon_url?: string }; fields?: EmbedField[]; image?: { url: string }; thumbnail?: { url: string }; footer?: { text: string; icon_url?: string }; timestamp?: string };
export type Payload = { content?: string; username?: string; avatar_url?: string; tts?: boolean; embeds?: Embed[]; allowed_mentions?: { parse: ("users" | "roles" | "everyone")[] }; flags?: number; thread_name?: string };
export type Sent = { id: string; channelId: string };

/** Discord's documented limits (https://discord.com/developers/docs/resources/message#embed-object-embed-limits). */
export const LIMITS = { content: 2000, username: 80, embeds: 10, title: 256, description: 4096, fields: 25, fieldName: 256, fieldValue: 1024, footer: 2048, author: 256, embedTotal: 6000, files: 10, fileBytes: 10 * 1024 * 1024 };

const isHttps = (u?: string) => !u || /^https:\/\/\S+$/i.test(u);

/** Problems that Discord would reject, as [path, limit] pairs (empty when the payload is valid). */
export function validate(p: Payload, fileCount = 0): { path: string; kind: "long" | "empty" | "url" | "many" | "name"; limit?: number }[] {
  const out: { path: string; kind: "long" | "empty" | "url" | "many" | "name"; limit?: number }[] = [];
  const long = (path: string, s: string | undefined, limit: number) => s && s.length > limit && out.push({ path, kind: "long", limit });
  long("content", p.content, LIMITS.content);
  long("username", p.username, LIMITS.username);
  if (p.username && /discord|clyde|@|#|:|```/i.test(p.username)) out.push({ path: "username", kind: "name" });
  if (!isHttps(p.avatar_url)) out.push({ path: "avatar_url", kind: "url" });
  const embeds = p.embeds ?? [];
  if (embeds.length > LIMITS.embeds) out.push({ path: "embeds", kind: "many", limit: LIMITS.embeds });
  let total = 0;
  embeds.forEach((e, i) => {
    const at = `embeds.${i}`;
    long(`${at}.title`, e.title, LIMITS.title);
    long(`${at}.description`, e.description, LIMITS.description);
    long(`${at}.footer`, e.footer?.text, LIMITS.footer);
    long(`${at}.author`, e.author?.name, LIMITS.author);
    for (const [k, u] of [["url", e.url], ["image", e.image?.url], ["thumbnail", e.thumbnail?.url], ["author.url", e.author?.url]] as const) if (!isHttps(u)) out.push({ path: `${at}.${k}`, kind: "url" });
    const f = e.fields ?? [];
    if (f.length > LIMITS.fields) out.push({ path: `${at}.fields`, kind: "many", limit: LIMITS.fields });
    f.forEach((x, j) => {
      if (!x.name.trim() || !x.value.trim()) out.push({ path: `${at}.fields.${j}`, kind: "empty" });
      long(`${at}.fields.${j}.name`, x.name, LIMITS.fieldName);
      long(`${at}.fields.${j}.value`, x.value, LIMITS.fieldValue);
    });
    const size = (e.title?.length ?? 0) + (e.description?.length ?? 0) + (e.footer?.text.length ?? 0) + (e.author?.name.length ?? 0) + f.reduce((n, x) => n + x.name.length + x.value.length, 0);
    total += size;
    if (!size && !e.image && !e.thumbnail) out.push({ path: at, kind: "empty" });
  });
  if (total > LIMITS.embedTotal) out.push({ path: "embeds", kind: "long", limit: LIMITS.embedTotal });
  if (fileCount > LIMITS.files) out.push({ path: "files", kind: "many", limit: LIMITS.files });
  if (!p.content?.trim() && !embeds.length && !fileCount) out.push({ path: "content", kind: "empty" });
  return out;
}

/** Drop empty strings and empty objects so Discord gets a minimal payload. Mentions are off unless `mentions` is set. */
export function clean(p: Payload, mentions = false): Payload {
  const s = (x?: string) => (x && x.trim() ? x : undefined);
  const embeds = (p.embeds ?? []).map((e) => {
    const o: Embed = {};
    if (s(e.title)) o.title = e.title;
    if (s(e.description)) o.description = e.description;
    if (s(e.url)) o.url = e.url!.trim();
    if (typeof e.color === "number" && e.color >= 0) o.color = e.color;
    if (e.author && s(e.author.name)) o.author = { name: e.author.name, ...(s(e.author.url) ? { url: e.author.url } : {}), ...(s(e.author.icon_url) ? { icon_url: e.author.icon_url } : {}) };
    const fields = (e.fields ?? []).filter((f) => s(f.name) || s(f.value));
    if (fields.length) o.fields = fields.map((f) => ({ name: f.name, value: f.value, ...(f.inline ? { inline: true } : {}) }));
    if (s(e.image?.url)) o.image = { url: e.image!.url.trim() };
    if (s(e.thumbnail?.url)) o.thumbnail = { url: e.thumbnail!.url.trim() };
    if (e.footer && s(e.footer.text)) o.footer = { text: e.footer.text, ...(s(e.footer.icon_url) ? { icon_url: e.footer.icon_url } : {}) };
    if (s(e.timestamp)) o.timestamp = e.timestamp;
    return o;
  });
  const out: Payload = { allowed_mentions: { parse: mentions ? ["users", "roles", "everyone"] : [] } };
  if (s(p.content)) out.content = p.content;
  if (s(p.username)) out.username = p.username!.trim();
  if (s(p.avatar_url)) out.avatar_url = p.avatar_url!.trim();
  if (p.tts) out.tts = true;
  if (embeds.length) out.embeds = embeds;
  if (p.flags) out.flags = p.flags;
  if (s(p.thread_name)) out.thread_name = p.thread_name!.trim();
  return out;
}

/** "#5865f2" -> 0x5865f2; null when empty or invalid. */
export const hexToInt = (h: string): number | null => (/^#?[0-9a-f]{6}$/i.test(h.trim()) ? parseInt(h.trim().replace("#", ""), 16) : null);
export const intToHex = (n?: number) => (typeof n === "number" ? "#" + n.toString(16).padStart(6, "0") : "");

async function call(entry: string, path: string, init: RequestInit): Promise<Response> {
  try {
    const res = await vaultFetch(entry, path, init);
    if (res.status === 429) {
      const j = (await res.json().catch(() => ({}))) as { retry_after?: number; message?: string };
      throw new LlmError("quota", `${j.message ?? "rate limited"} (retry after ${Math.ceil(j.retry_after ?? 1)} s)`, 429);
    }
    if (res.status === 404) throw new LlmError("badKey", "Unknown Webhook", 404);
    if (!res.ok) throw await httpError(res);
    return res;
  } catch (e) {
    throw netError(e);
  }
}

function body(p: Payload, files?: File[]): { body: BodyInit; headers?: Record<string, string> } {
  if (!files?.length) return { body: JSON.stringify(p), headers: { "content-type": "application/json" } };
  const fd = new FormData();
  fd.append("payload_json", JSON.stringify({ ...p, attachments: files.map((f, i) => ({ id: i, filename: f.name })) }));
  files.forEach((f, i) => fd.append(`files[${i}]`, f, f.name));
  return { body: fd };
}
const q = (threadId?: string, wait = true) => {
  const u = new URLSearchParams();
  if (wait) u.set("wait", "true");
  if (threadId && /^\d{5,30}$/.test(threadId)) u.set("thread_id", threadId);
  const s = u.toString();
  return s ? "?" + s : "";
};

export async function send(entry: string, p: Payload, opts: { files?: File[]; threadId?: string; signal?: AbortSignal } = {}): Promise<Sent> {
  const b = body(p, opts.files);
  const res = await call(entry, q(opts.threadId), { method: "POST", ...b, signal: opts.signal });
  const j = (await res.json()) as { id: string; channel_id: string };
  return { id: j.id, channelId: j.channel_id };
}

export async function edit(entry: string, messageId: string, p: Payload, opts: { files?: File[]; threadId?: string } = {}): Promise<void> {
  if (!/^\d{5,30}$/.test(messageId)) throw new LlmError("other", "invalid message id");
  const b = body(p, opts.files);
  await call(entry, `/messages/${messageId}${q(opts.threadId, false)}`, { method: "PATCH", ...b });
}

export async function remove(entry: string, messageId: string, threadId?: string): Promise<void> {
  if (!/^\d{5,30}$/.test(messageId)) throw new LlmError("other", "invalid message id");
  await call(entry, `/messages/${messageId}${q(threadId, false)}`, { method: "DELETE" });
}

/** Webhook name and channel, for the saved row. Uses a typed URL (before saving), checked against the webhook pattern. */
export async function inspect(url: string, signal?: AbortSignal): Promise<{ name: string; channelId: string; guildId?: string }> {
  const u = url.trim();
  if (!DISCORD_WEBHOOK_RE.test(u)) throw new LlmError("other", "not a Discord webhook URL");
  const res = await fetch(u, { credentials: "omit", referrerPolicy: "no-referrer", redirect: "error", cache: "no-store", signal });
  if (res.status === 404 || res.status === 401) throw new LlmError("badKey", "Unknown Webhook", res.status);
  if (!res.ok) throw await httpError(res);
  const j = (await res.json()) as { name?: string; channel_id: string; guild_id?: string };
  return { name: j.name ?? "", channelId: j.channel_id, guildId: j.guild_id };
}

/** Parse a pasted message JSON (Discohook-style {content, embeds, username, avatar_url} or {messages:[{data}]}). */
export function parsePayload(text: string): Payload {
  const j = JSON.parse(text) as Payload & { messages?: { data?: Payload }[] };
  const p = j.messages?.[0]?.data ?? j;
  if (typeof p !== "object" || !p) throw new Error("not an object");
  return { content: p.content ?? "", username: p.username, avatar_url: p.avatar_url, tts: !!p.tts, embeds: Array.isArray(p.embeds) ? p.embeds : [], thread_name: p.thread_name };
}
