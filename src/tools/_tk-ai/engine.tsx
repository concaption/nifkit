"use client";
// One AI layer for the "your key" tools: Chrome's built-in model (Gemini Nano, Prompt API) on this device, or
// Google's Gemini API with the user's own key. Tools call ai.run() and get text back, whichever engine is active.
// Strings come from the tool's `t`: keys g*, eng*, ai* (see memory/features/tools-tk-ai.md for the block).
import { useCallback, useEffect, useMemo, useState } from "react";
import { KeyRound } from "@/components/icons";
import { Select } from "@/components/ui/Select";
import { cn } from "@/lib/utils";
import { fmt, Segmented } from "../kit";
import { aiGlobal, classifyError, isReady, pageLang, readStream, useAiModel } from "../_ai-writing/ai";
import { AiStatus } from "../_ai-writing/AiStatus";
import { generate, GeminiError, listModels, USE_VAULT, type Part } from "./gemini";
import { getModel, getModels, hasStoredKey, KEY_EVENT, pickDefault, setModel, setModels } from "./keystore";
import { VAULT_EN, VaultKeyPanel } from "../kit-vault";

export type EngineId = "device" | "gemini";
type T = Record<string, string>;
const ENGINE_PREF = "nifkit:ai:engine";

/** Stored-key state, shared by every component on the page and kept in sync across tabs. */
export function useGeminiKey() {
  const [has, setHas] = useState(false);
  const [model, setM] = useState("");
  const [models, setMs] = useState<string[]>([]);
  const sync = useCallback(() => {
    setHas(hasStoredKey());
    setM(getModel());
    setMs(getModels());
  }, []);
  useEffect(() => {
    sync();
    const onStorage = (e: StorageEvent) => (e.key?.startsWith("nifkit:gemini") || e.key === "nifkit:vault") && sync();
    window.addEventListener(KEY_EVENT, sync);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(KEY_EVENT, sync);
      window.removeEventListener("storage", onStorage);
    };
  }, [sync]);
  return { has, model, models };
}

export type RunReq = {
  system?: string;
  /** Text prompt. Extra parts (images, audio) are Gemini only. */
  prompt: string;
  parts?: Part[];
  history?: { role: "user" | "model"; text: string }[];
  /** Plain JSON Schema; both engines then answer with JSON text. */
  schema?: object;
  temperature?: number;
  signal?: AbortSignal;
  onText?: (soFar: string) => void;
};

/**
 * @param device true when Chrome's on-device model can do this tool's job (text in, text out). It becomes the
 *               default engine whenever it is ready; otherwise the tool uses Gemini with the user's key.
 */
export function useAi({ device }: { device: boolean }) {
  const key = useGeminiKey();
  const lang = pageLang();
  const lmOpts = useMemo(() => (device ? { expectedInputs: [{ type: "text", languages: [lang] }], expectedOutputs: [{ type: "text", languages: [lang] }] } : null), [device, lang]);
  const lm = useAiModel("LanguageModel", lmOpts);
  const [pref, setPrefState] = useState<EngineId | null>(null);
  useEffect(() => {
    try {
      const v = localStorage.getItem(ENGINE_PREF);
      if (v === "device" || v === "gemini") setPrefState(v);
    } catch {}
  }, []);
  const setEngine = useCallback((e: EngineId) => {
    setPrefState(e);
    try {
      localStorage.setItem(ENGINE_PREF, e);
    } catch {}
  }, []);

  const deviceOk = device && isReady(lm.state);
  const engine: EngineId = !device ? "gemini" : pref === "gemini" || (pref == null && !deviceOk && key.has) ? "gemini" : pref === "device" || deviceOk || lm.state === "checking" ? "device" : "gemini";
  const ready = engine === "device" ? deviceOk : key.has;

  const run = useCallback(
    async (r: RunReq): Promise<string> => {
      if (engine === "gemini") {
        if (!hasStoredKey()) throw new GeminiError("badKey", "no key");
        return generate({ key: USE_VAULT, model: getModel(), system: r.system, parts: [{ text: r.prompt }, ...(r.parts ?? [])], history: r.history, schema: r.schema, temperature: r.temperature, signal: r.signal, onText: r.onText });
      }
      await lm.get(); // downloads the model the first time (needs the click that called run)
      const api = aiGlobal("LanguageModel");
      const initialPrompts = [
        ...(r.system ? [{ role: "system", content: r.system }] : []),
        ...(r.history ?? []).map((h) => ({ role: h.role === "model" ? "assistant" : "user", content: h.text })),
      ];
      const session = await api.create({ ...lmOpts, initialPrompts, signal: r.signal });
      try {
        const stream = session.promptStreaming(r.prompt, { signal: r.signal, ...(r.schema ? { responseConstraint: r.schema } : {}) });
        return await readStream(stream, (s) => r.onText?.(s));
      } finally {
        session.destroy?.();
      }
    },
    [engine, lm, lmOpts],
  );

  return { engine, setEngine, ready, device, lm, key, run };
}
export type Ai = ReturnType<typeof useAi>;

/** A friendly message for any error from either engine; null when the user cancelled. */
export function aiErrorText(e: unknown, t: T): string | null {
  if (e instanceof GeminiError) {
    switch (e.kind) {
      case "aborted":
        return null;
      case "badKey":
        return t.gErrBadKey;
      case "quota":
        return t.gErrQuota;
      case "denied":
        return t.gErrDenied;
      case "model":
        return t.gErrModel;
      case "tooBig":
        return t.gErrTooBig;
      case "blocked":
        return fmt(t.gErrBlocked, { reason: e.message });
      case "network":
        return t.gErrNetwork;
      case "locked":
        return VAULT_EN.vaultErrLocked;
      default:
        return fmt(t.gErrOther, { msg: e.message });
    }
  }
  if (e instanceof SyntaxError) return t.gErrJson;
  const k = classifyError(e);
  if (k.kind === "aborted") return null;
  return k.kind === "activation" ? t.aiNeedsClick : k.kind === "quota" ? t.aiTooLong : fmt(t.aiFailed, { msg: k.message });
}

/** Engine picker (when the on-device model can do the job) plus the status of the chosen engine. */
export function AiEngine({ ai, t, className }: { ai: Ai; t: T; className?: string }) {
  return (
    <div className={cn("space-y-3", className)}>
      {ai.device && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <Segmented
            label={t.engLabel}
            showLabel
            size="sm"
            value={ai.engine}
            onChange={ai.setEngine}
            options={[
              { value: "device", label: t.engDevice },
              { value: "gemini", label: t.engGemini },
            ]}
          />
          <p className="text-xs text-text-tertiary">{ai.engine === "device" ? t.engDeviceHint : t.engGeminiHint}</p>
        </div>
      )}
      {ai.engine === "device" ? (
        <AiStatus t={t} apis={["LanguageModel"]} state={ai.lm.state} progress={ai.lm.progress} onDownload={() => ai.lm.get().catch(() => {})} />
      ) : (
        <KeyPanel t={t} />
      )}
    </div>
  );
}

/** Set up, use or remove the Gemini key (stored in the shared key vault). Compact once a key is saved. */
export function KeyPanel({ t, className }: { t: T; className?: string }) {
  const { has, model, models } = useGeminiKey();
  return (
    <div className={cn("space-y-2", className)}>
      {!has && (
        <div>
          <p className="flex items-center gap-2 text-sm font-semibold text-text-primary">
            <KeyRound size={16} aria-hidden="true" className="shrink-0 text-brand-primary" />
            {t.gTitle}
          </p>
          <p className="mt-1 text-sm text-text-secondary">{t.gIntro}</p>
        </div>
      )}
      <VaultKeyPanel
        providers={["gemini"]}
        verify={async (_p, key) => {
          try {
            const list = await listModels(key);
            setModels(list);
            if (!list.includes(getModel())) setModel(pickDefault(list));
          } catch (e) {
            throw new Error(aiErrorText(e, t) ?? "");
          }
        }}
        savedExtra={models.length > 1 ? <Select size="sm" label={t.gModel} value={model} onChange={setModel} options={models.map((m) => ({ value: m, label: m }))} containerClassName="w-56" /> : undefined}
      />
    </div>
  );
}

/**
 * Gemini as a second engine for tools that already use Chrome's built-in AI their own way (ai-writer,
 * paragraph-rewriter, text-summarizer, speech-to-text). `deviceReady` / `deviceChecking` describe the tool's
 * own on-device engine; the choice is shared with useAi through the same remembered preference.
 */
export function useGeminiChoice(deviceReady: boolean, deviceChecking = false) {
  const key = useGeminiKey();
  const [pref, setPrefState] = useState<EngineId | null>(null);
  useEffect(() => {
    try {
      const v = localStorage.getItem(ENGINE_PREF);
      if (v === "device" || v === "gemini") setPrefState(v);
    } catch {}
  }, []);
  const setEngine = useCallback((e: EngineId) => {
    setPrefState(e);
    try {
      localStorage.setItem(ENGINE_PREF, e);
    } catch {}
  }, []);
  const on = pref === "gemini" || (pref == null && !deviceReady && !deviceChecking && key.has);
  const engine: EngineId = on ? "gemini" : "device";
  const run = useCallback(async (r: Omit<RunReq, "parts"> & { parts?: Part[] }) => {
    if (!hasStoredKey()) throw new GeminiError("badKey", "no key");
    return generate({ key: USE_VAULT, model: getModel(), system: r.system, parts: [{ text: r.prompt }, ...(r.parts ?? [])], history: r.history, schema: r.schema, temperature: r.temperature, signal: r.signal, onText: r.onText });
  }, []);
  return { on, engine, setEngine, has: key.has, ready: on ? key.has : deviceReady, run };
}
export type GeminiChoice = ReturnType<typeof useGeminiChoice>;

/** Engine toggle for those tools: the tool's own device status as children, or the key panel. */
export function GeminiSwitch({ g, t, children, deviceLabel }: { g: GeminiChoice; t: T; children: React.ReactNode; deviceLabel?: string }) {
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <Segmented
          label={t.engLabel}
          showLabel
          size="sm"
          value={g.engine}
          onChange={g.setEngine}
          options={[
            { value: "device", label: deviceLabel ?? t.engDevice },
            { value: "gemini", label: t.engGemini },
          ]}
        />
        <p className="text-xs text-text-tertiary">{g.on ? t.engGeminiHint : t.engDeviceHint}</p>
      </div>
      {g.on ? <KeyPanel t={t} /> : children}
    </div>
  );
}
