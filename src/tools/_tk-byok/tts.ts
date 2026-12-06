// Cloud text to speech on the user's own key: OpenAI (/v1/audio/speech) and ElevenLabs (/v1/text-to-speech).
// Requests go through vaultFetch. Long text is split at sentence ends and the MP3 parts are joined (MP3 frames
// concatenate cleanly). Node-tested with mocked fetch (t/tts.test.mjs).
import { vaultFetch } from "@/lib/key-vault";
import { LlmError } from "./llm";
import { httpError, netError } from "./http";

export type TtsProvider = "openai" | "elevenlabs";
export type TtsModel = { id: string; provider: TtsProvider; label: string; maxChars: number; instructions?: boolean; per1k: number; unit: "usd" | "credits" };

/** per1k: approximate list price per 1,000 characters (USD for OpenAI, credits for ElevenLabs), 2026. */
export const TTS_MODELS: TtsModel[] = [
  { id: "gpt-4o-mini-tts", provider: "openai", label: "GPT-4o mini TTS", maxChars: 4000, instructions: true, per1k: 0.012, unit: "usd" },
  { id: "tts-1", provider: "openai", label: "TTS-1", maxChars: 4000, per1k: 0.015, unit: "usd" },
  { id: "tts-1-hd", provider: "openai", label: "TTS-1 HD", maxChars: 4000, per1k: 0.03, unit: "usd" },
  { id: "eleven_multilingual_v2", provider: "elevenlabs", label: "Multilingual v2", maxChars: 9000, per1k: 1000, unit: "credits" },
  { id: "eleven_turbo_v2_5", provider: "elevenlabs", label: "Turbo v2.5", maxChars: 9000, per1k: 500, unit: "credits" },
  { id: "eleven_flash_v2_5", provider: "elevenlabs", label: "Flash v2.5", maxChars: 9000, per1k: 500, unit: "credits" },
];

export const OPENAI_VOICES = ["alloy", "ash", "ballad", "coral", "echo", "fable", "nova", "onyx", "sage", "shimmer", "verse"];
/** Voices in every ElevenLabs account (premade library); the account's own voices are listed with listElevenVoices. */
export const ELEVEN_DEFAULT_VOICES: Voice[] = [
  { id: "21m00Tcm4TlvDq8ikWAM", name: "Rachel" },
  { id: "EXAVITQu4vr4xnSDxMaL", name: "Sarah" },
  { id: "pNInz6obpgDQGcFmaJgB", name: "Adam" },
  { id: "ErXwobaYiN019PkySvjV", name: "Antoni" },
  { id: "JBFqnCBsd6RMkjVDRZzb", name: "George" },
  { id: "XB0fDUnXU5powFXDhCwa", name: "Charlotte" },
];
export type Voice = { id: string; name: string; desc?: string; preview?: string };

/** Split text into parts no longer than max characters, at paragraph, sentence, then word boundaries. */
export function splitText(text: string, max: number): string[] {
  const out: string[] = [];
  let cur = "";
  const push = () => {
    if (cur.trim()) out.push(cur.trim());
    cur = "";
  };
  const pieces = text.replace(/\r\n?/g, "\n").split(/(?<=[.!?。！？\n])\s+/);
  for (let p of pieces) {
    while (p.length > max) {
      push();
      let cut = p.lastIndexOf(" ", max);
      if (cut < max / 2) cut = max;
      out.push(p.slice(0, cut).trim());
      p = p.slice(cut);
    }
    if (cur.length + p.length + 1 > max) push();
    cur += (cur ? " " : "") + p;
  }
  push();
  return out;
}

export type TtsReq = { provider: TtsProvider; model: string; voice: string; text: string; speed?: number; instructions?: string; stability?: number; similarity?: number; signal?: AbortSignal; onPart?: (done: number, total: number) => void };

export async function synthesize(r: TtsReq): Promise<Blob> {
  const m = TTS_MODELS.find((x) => x.id === r.model);
  const parts = splitText(r.text, m?.maxChars ?? 4000);
  if (!parts.length) throw new LlmError("other", "empty");
  const blobs: Blob[] = [];
  try {
    for (let i = 0; i < parts.length; i++) {
      blobs.push(r.provider === "openai" ? await openai(r, parts[i]) : await eleven(r, parts[i], parts[i - 1], parts[i + 1]));
      r.onPart?.(i + 1, parts.length);
    }
  } catch (e) {
    throw netError(e);
  }
  return new Blob(blobs, { type: "audio/mpeg" });
}

async function openai(r: TtsReq, input: string): Promise<Blob> {
  const body: Record<string, unknown> = { model: r.model, voice: r.voice, input, response_format: "mp3" };
  if (r.speed && r.speed !== 1) body.speed = Math.max(0.25, Math.min(4, r.speed));
  if (r.instructions?.trim() && r.model === "gpt-4o-mini-tts") body.instructions = r.instructions.trim();
  const res = await vaultFetch("openai", "https://api.openai.com/v1/audio/speech", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal: r.signal });
  if (!res.ok) throw await httpError(res);
  return res.blob();
}

async function eleven(r: TtsReq, text: string, prev?: string, next?: string): Promise<Blob> {
  const body: Record<string, unknown> = { text, model_id: r.model };
  const vs: Record<string, number> = {};
  if (r.stability != null) vs.stability = r.stability;
  if (r.similarity != null) vs.similarity_boost = r.similarity;
  if (r.speed && r.speed !== 1) vs.speed = Math.max(0.7, Math.min(1.2, r.speed));
  if (Object.keys(vs).length) body.voice_settings = vs;
  // Neighbouring text keeps the intonation natural across part boundaries.
  if (prev) body.previous_text = prev.slice(-500);
  if (next) body.next_text = next.slice(0, 500);
  const url = `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(r.voice)}?output_format=mp3_44100_128`;
  const res = await vaultFetch("elevenlabs", url, { method: "POST", headers: { "content-type": "application/json", accept: "audio/mpeg" }, body: JSON.stringify(body), signal: r.signal });
  if (!res.ok) {
    const e = await httpError(res);
    // ElevenLabs answers 401 for an empty credit balance; that is not a bad key.
    throw /quota_exceeded|exceeds your quota|credits/i.test(e.message) ? new LlmError("quota", e.message, e.status) : e;
  }
  return res.blob();
}

/** The account's ElevenLabs voices (premade, cloned, library). Falls back to the premade list on error. */
export async function listElevenVoices(signal?: AbortSignal): Promise<Voice[]> {
  const res = await vaultFetch("elevenlabs", "https://api.elevenlabs.io/v1/voices", { signal });
  if (!res.ok) throw await httpError(res);
  const j = (await res.json()) as { voices?: { voice_id: string; name: string; category?: string; labels?: Record<string, string>; preview_url?: string }[] };
  return (j.voices ?? []).map((v) => ({ id: v.voice_id, name: v.name, desc: [v.labels?.accent, v.labels?.gender, v.labels?.age, v.category].filter(Boolean).join(" · "), preview: v.preview_url }));
}

/** Cost hint for text of n characters. */
export function costOf(model: string, chars: number): { value: number; unit: "usd" | "credits" } {
  const m = TTS_MODELS.find((x) => x.id === model) ?? TTS_MODELS[0];
  return { value: (chars / 1000) * m.per1k, unit: m.unit };
}
