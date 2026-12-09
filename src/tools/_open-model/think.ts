// Pure helpers for reasoning models (no DOM, no React), so they can be unit-tested with plain Node.
export type ThinkMsg = { role: "system" | "user" | "assistant"; content: string };

/**
 * Split a reasoning model's output into its thinking and its answer. The thinking runs from the start (after an
 * optional `<think>`) to `</think>`; until that tag arrives everything is thinking and the answer is empty.
 */
export function splitThink(raw: string): { thinking: string; answer: string; done: boolean } {
  const s = raw.replace(/^\s*<think>/, "");
  const end = s.indexOf("</think>");
  // While streaming, a tag can arrive in pieces ("<thi", "</th"): hide the piece instead of showing it.
  if (end < 0) return { thinking: s.replace(/^\s*<(t(h(i(nk?)?)?)?)?$/, "").replace(/<(\/(t(h(i(nk?)?)?)?)?)?$/, "").trim(), answer: "", done: false };
  return { thinking: s.slice(0, end).trim(), answer: s.slice(end + 8).replace(/^\s+/, ""), done: true };
}

/** Merge system messages into the first user message (for models trained without a system role). */
export function foldSystem(msgs: ThinkMsg[]): ThinkMsg[] {
  const sys = msgs.filter((x) => x.role === "system").map((x) => x.content.trim()).filter(Boolean).join("\n\n");
  const rest = msgs.filter((x) => x.role !== "system");
  if (!sys) return rest;
  const i = rest.findIndex((x) => x.role === "user");
  if (i < 0) return [{ role: "user", content: sys }, ...rest];
  return rest.map((x, k) => (k === i ? { ...x, content: `${sys}\n\n${x.content}` } : x));
}

