// HTTP helpers for the non-chat BYOK tools (no React, node-testable).
import { VaultError } from "@/lib/key-vault";
import { LlmError } from "./llm";

/** HTTP response to an LlmError-style error (for the non-chat tools). */
export async function httpError(res: Response): Promise<LlmError> {
  let msg = `HTTP ${res.status}`;
  try {
    const txt = await res.text();
    try {
      const j = JSON.parse(txt) as Record<string, unknown>;
      const e = j.error as { message?: string } | string | undefined;
      const d = j.detail as { message?: string; status?: string } | string | undefined;
      const pick = [typeof e === "string" ? e : e?.message, j.message, j.description, typeof d === "string" ? d : d?.message && `${d.message}${d.status ? ` (${d.status})` : ""}`, j.title].find((x) => typeof x === "string" && x);
      if (pick) msg = pick as string;
    } catch {
      if (txt && txt.length < 300) msg = txt;
    }
  } catch {}
  const st = res.status;
  if (st === 401 || st === 403) return new LlmError("badKey", msg, st);
  if (st === 429 || st === 402) return new LlmError("quota", msg, st);
  return new LlmError("other", msg, st);
}

/** Wraps fetch failures for the non-chat tools. */
export function netError(e: unknown): unknown {
  if ((e as { name?: string })?.name === "AbortError" || e instanceof VaultError || e instanceof LlmError) return e;
  if (e instanceof TypeError) return new LlmError("network", e.message);
  return e;
}
