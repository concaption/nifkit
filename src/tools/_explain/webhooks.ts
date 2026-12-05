// Webhook source detection and the key fields worth showing for each provider.
export type Detected = { source: string; event?: string; fields: [string, string][] };
type H = Record<string, string>;
type O = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

const get = (o: unknown, path: string): unknown => path.split(".").reduce<unknown>((a, k) => (a && typeof a === "object" ? (a as O)[k] : undefined), o);
const str = (v: unknown) => (v === undefined || v === null ? "" : typeof v === "object" ? JSON.stringify(v) : String(v));
const unix = (v: unknown) => (typeof v === "number" ? new Date((v > 1e12 ? v : v * 1000)).toISOString() : str(v));
function pick(o: unknown, list: [string, string, ((v: unknown) => string)?][]): [string, string][] {
  const out: [string, string][] = [];
  for (const [label, path, f] of list) {
    const v = get(o, path);
    if (v !== undefined && v !== null && v !== "") out.push([label, (f ?? str)(v)]);
  }
  return out;
}
const money = (amount: unknown, cur: unknown, cents = true) => (typeof amount === "number" ? `${(cents ? amount / 100 : amount).toFixed(2)} ${str(cur).toUpperCase()}` : str(amount));

export function detect(p: unknown, h: H): Detected {
  const o = (p ?? {}) as O;
  if (h["stripe-signature"] || (o.object === "event" && /^evt_/.test(o.id ?? ""))) {
    const obj = o.data?.object ?? {};
    const f = pick(o, [["type", "type"], ["id", "id"], ["created", "created", unix], ["livemode", "livemode"], ["api_version", "api_version"]]);
    f.push(...pick(obj, [["data.object", "object"], ["data.object.id", "id"], ["customer", "customer"], ["status", "status"]]));
    const amt = obj.amount_total ?? obj.amount ?? obj.amount_paid ?? obj.amount_due;
    if (amt !== undefined) f.push(["amount", money(amt, obj.currency)]);
    return { source: "Stripe", event: o.type, fields: f };
  }
  if (h["x-github-event"] || (o.repository && o.sender && (o.repository.full_name || o.sender.login))) {
    const ev = h["x-github-event"] ?? (o.pull_request ? "pull_request" : o.issue ? "issues" : o.commits ? "push" : o.release ? "release" : o.workflow_run ? "workflow_run" : o.check_run ? "check_run" : o.zen ? "ping" : undefined);
    return {
      source: "GitHub",
      event: ev ? ev + (o.action ? `.${o.action}` : "") : o.action,
      fields: pick(o, [["action", "action"], ["repository", "repository.full_name"], ["sender", "sender.login"], ["ref", "ref"], ["pull_request", "pull_request.number"], ["title", "pull_request.title"], ["issue", "issue.number"], ["head_commit", "head_commit.message"], ["delivery", "__none"]]).concat(h["x-github-delivery"] ? [["delivery", h["x-github-delivery"]]] : []),
    };
  }
  if (o.object_kind) return { source: "GitLab", event: o.object_kind, fields: pick(o, [["object_kind", "object_kind"], ["project", "project.path_with_namespace"], ["user", "user_username"], ["user", "user.username"], ["ref", "ref"], ["action", "object_attributes.action"], ["title", "object_attributes.title"]]) };
  if (h["x-event-key"]) return { source: "Bitbucket", event: h["x-event-key"], fields: pick(o, [["repository", "repository.full_name"], ["actor", "actor.display_name"]]) };
  if (["event_callback", "url_verification", "block_actions", "view_submission", "app_rate_limited"].includes(o.type) || (o.team_id && o.api_app_id))
    return { source: "Slack", event: o.event?.type ? `${o.type}.${o.event.type}` : o.type, fields: pick(o, [["type", "type"], ["event.type", "event.type"], ["team_id", "team_id"], ["user", "event.user"], ["channel", "event.channel"], ["text", "event.text"], ["challenge", "challenge"], ["event_time", "event_time", unix]]) };
  if (h["x-shopify-topic"] || o.admin_graphql_api_id)
    return { source: "Shopify", event: h["x-shopify-topic"], fields: pick(o, [["topic", "__"], ["id", "id"], ["name", "name"], ["email", "email"], ["total_price", "total_price"], ["currency", "currency"], ["financial_status", "financial_status"], ["created_at", "created_at"]]).concat(h["x-shopify-shop-domain"] ? [["shop", h["x-shopify-shop-domain"]]] : []) };
  if (o.event_type && o.resource && /^WH-/.test(o.id ?? "")) return { source: "PayPal", event: o.event_type, fields: pick(o, [["event_type", "event_type"], ["id", "id"], ["resource_type", "resource_type"], ["resource.id", "resource.id"], ["summary", "summary"], ["create_time", "create_time"], ["amount", "resource.amount.value"], ["currency", "resource.amount.currency_code"]]) };
  if (o.AccountSid && (o.MessageSid || o.CallSid || o.SmsSid)) return { source: "Twilio", event: o.MessageStatus ?? o.CallStatus ?? o.SmsStatus, fields: pick(o, [["From", "From"], ["To", "To"], ["Body", "Body"], ["MessageStatus", "MessageStatus"], ["CallStatus", "CallStatus"], ["MessageSid", "MessageSid"], ["CallSid", "CallSid"]]) };
  if (Array.isArray(p) && p.length && (p as O[])[0].sg_event_id) {
    const evs = [...new Set((p as O[]).map((e) => e.event))].join(", ");
    return { source: "SendGrid", event: evs, fields: [["events", String(p.length)], ["types", evs], ["email", str((p as O[])[0].email)]] };
  }
  if (Array.isArray(p) && p.length && (p as O[])[0].subscriptionType) return { source: "HubSpot", event: (p as O[])[0].subscriptionType, fields: [["events", String(p.length)], ...pick((p as O[])[0], [["subscriptionType", "subscriptionType"], ["objectId", "objectId"], ["portalId", "portalId"], ["occurredAt", "occurredAt", unix]])] };
  if (o.signature && o["event-data"]) return { source: "Mailgun", event: o["event-data"].event, fields: pick(o, [["event", "event-data.event"], ["recipient", "event-data.recipient"], ["timestamp", "event-data.timestamp", unix], ["subject", "event-data.message.headers.subject"]]) };
  if (o.application_id && typeof o.type === "number" && o.token) return { source: "Discord", event: `interaction type ${o.type}`, fields: pick(o, [["type", "type"], ["command", "data.name"], ["guild_id", "guild_id"], ["user", "member.user.username"]]) };
  if (o.event && o.payload && o.event_ts) return { source: "Zoom", event: o.event, fields: pick(o, [["event", "event"], ["event_ts", "event_ts", unix], ["topic", "payload.object.topic"], ["id", "payload.object.id"]]) };
  if (typeof o.event === "string" && o.payload && o.created_by) return { source: "Calendly", event: o.event, fields: pick(o, [["event", "event"], ["created_at", "created_at"], ["email", "payload.email"], ["name", "payload.name"]]) };
  if (o.type === "notification_event" && o.topic) return { source: "Intercom", event: o.topic, fields: pick(o, [["topic", "topic"], ["id", "id"], ["created_at", "created_at", unix]]) };
  if (o.webhookEvent) return { source: "Jira", event: o.webhookEvent, fields: pick(o, [["webhookEvent", "webhookEvent"], ["issue", "issue.key"], ["summary", "issue.fields.summary"], ["user", "user.displayName"], ["timestamp", "timestamp", unix]]) };
  if (o.event_type === "form_response") return { source: "Typeform", event: o.event_type, fields: pick(o, [["form_id", "form_response.form_id"], ["submitted_at", "form_response.submitted_at"], ["answers", "form_response.answers.length"]]) };
  if (o.notification_id && o.event_type) return { source: "Paddle", event: o.event_type, fields: pick(o, [["event_type", "event_type"], ["occurred_at", "occurred_at"], ["id", "data.id"], ["status", "data.status"]]) };
  if (o.alert_name) return { source: "Paddle Classic", event: o.alert_name, fields: pick(o, [["alert_name", "alert_name"], ["email", "email"], ["status", "status"]]) };
  if (o.merchant_id && o.event_id && o.type) return { source: "Square", event: o.type, fields: pick(o, [["type", "type"], ["event_id", "event_id"], ["created_at", "created_at"], ["merchant_id", "merchant_id"]]) };
  if (o.action && o.type && o.data && (o.organizationId || o.webhookId)) return { source: "Linear", event: `${o.type}.${o.action}`, fields: pick(o, [["type", "type"], ["action", "action"], ["title", "data.title"], ["url", "url"]]) };
  if (h["svix-id"] || (o.object === "event" && o.type && o.data)) return { source: h["svix-id"] ? "Svix (Clerk, Resend and others)" : "Clerk", event: o.type, fields: pick(o, [["type", "type"], ["id", "data.id"], ["timestamp", "timestamp", unix]]) };
  if (typeof o.type === "string" && /\./.test(o.type) && o.payload && o.createdAt) return { source: "Vercel", event: o.type, fields: pick(o, [["type", "type"], ["createdAt", "createdAt", unix], ["deployment", "payload.deployment.url"], ["project", "payload.project.id"]]) };
  const ev = o.type ?? o.event ?? o.event_type ?? o.eventType ?? o.topic ?? o.action;
  return { source: "", event: typeof ev === "string" ? ev : undefined, fields: pick(o, [["id", "id"], ["type", "type"], ["event", "event"], ["created", "created"], ["timestamp", "timestamp"]]) };
}

export function parseHeaders(s: string): H {
  const h: H = {};
  for (const line of s.split(/\r?\n/)) {
    const i = line.indexOf(":");
    if (i > 0) h[line.slice(0, i).trim().toLowerCase()] = line.slice(i + 1).trim();
  }
  return h;
}

/** Parse JSON, or a form-encoded body (Twilio, Slack slash commands) into an object. */
export function parseBody(s: string): { value: unknown; form: boolean } {
  const x = s.trim();
  if (!x) return { value: null, form: false };
  try {
    return { value: JSON.parse(x), form: false };
  } catch (e) {
    if (/^[\w.%+-]+=[^&]*(&[\w.%+-]+=[^&]*)*$/.test(x)) {
      const o: Record<string, string> = {};
      for (const [k, v] of new URLSearchParams(x)) o[k] = v;
      if (o.payload && /^[{[]/.test(o.payload)) {
        try {
          return { value: JSON.parse(o.payload), form: true };
        } catch {
          /* keep form */
        }
      }
      return { value: o, form: true };
    }
    throw e;
  }
}

const enc = new TextEncoder();
async function hmac(key: Uint8Array, msg: string) {
  const k = await crypto.subtle.importKey("raw", key as BufferSource, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", k, enc.encode(msg)));
}
const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
const b64 = (b: Uint8Array) => btoa(String.fromCharCode(...b));

export type Scheme = "github" | "stripe" | "slack" | "shopify" | "svix" | "hex" | "base64";

/** Compute the expected signature and compare with the received one. Returns [ok, expected]. */
export async function verify(scheme: Scheme, secret: string, body: string, h: H, sigIn: string, tsIn: string): Promise<[boolean, string]> {
  const key = enc.encode(secret);
  if (scheme === "github") {
    const exp = "sha256=" + hex(await hmac(key, body));
    return [exp === (sigIn || h["x-hub-signature-256"] || "").trim(), exp];
  }
  if (scheme === "stripe") {
    const header = sigIn || h["stripe-signature"] || "";
    const parts = Object.fromEntries(header.split(",").map((p) => p.split("=").map((x) => x.trim()) as [string, string]).filter((x) => x.length === 2));
    const t = tsIn || parts.t || "";
    const exp = hex(await hmac(key, `${t}.${body}`));
    const v1 = header.split(",").filter((p) => p.trim().startsWith("v1=")).map((p) => p.trim().slice(3));
    return [v1.includes(exp), `t=${t},v1=${exp}`];
  }
  if (scheme === "slack") {
    const t = tsIn || h["x-slack-request-timestamp"] || "";
    const exp = "v0=" + hex(await hmac(key, `v0:${t}:${body}`));
    return [exp === (sigIn || h["x-slack-signature"] || "").trim(), exp];
  }
  if (scheme === "shopify") {
    const exp = b64(await hmac(key, body));
    return [exp === (sigIn || h["x-shopify-hmac-sha256"] || "").trim(), exp];
  }
  if (scheme === "svix") {
    const raw = secret.replace(/^whsec_/, "");
    const k = Uint8Array.from(atob(raw), (ch) => ch.charCodeAt(0));
    const id = h["svix-id"] ?? h["webhook-id"] ?? "";
    const t = tsIn || h["svix-timestamp"] || h["webhook-timestamp"] || "";
    const exp = b64(await hmac(k, `${id}.${t}.${body}`));
    const got = (sigIn || h["svix-signature"] || h["webhook-signature"] || "").split(" ").map((s) => s.replace(/^v1,/, ""));
    return [got.includes(exp), `v1,${exp}`];
  }
  const mac = await hmac(key, body);
  const exp = scheme === "hex" ? hex(mac) : b64(mac);
  return [exp === sigIn.trim().replace(/^sha256=/, ""), exp];
}
