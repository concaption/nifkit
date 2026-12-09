"use client";
// One AI layer for the AI tools: Chrome's built-in model (Gemini Nano, Prompt API) on this device, a free open
// model that runs in any browser (transformers.js, see ../_open-model), or Google's Gemini API with the user's own
// key. Tools call ai.run() and get text back, whichever engine is active.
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
import { generate as openGenerate, initOpenModel, openState, target, useOpenModel } from "../_open-model/client";
import { modelById } from "../_open-model/models";
import { errText as openErrText, OpenModelPanel, panelStrings } from "../_open-model/OpenModelPanel";

export type EngineId = "device" | "open" | "gemini";
const isEngine = (v: string | null): v is EngineId => v === "device" || v === "open" || v === "gemini";

export class OpenModelError extends Error {
  constructor(public kind: string, message: string) {
    super(message);
  }
}

function openMb() {
  const st = openState();
  const m = modelById(st.model);
  return m && st.hw ? target(m, st.hw).mb : undefined;
}

/** Run the open model with the same request shape as the other engines. JSON answers are checked and retried once. */
export async function runOpen(r: RunReq): Promise<string> {
  const schemaNote = r.schema ? `\n\nReply with only one JSON object that matches this JSON Schema, with no other text:\n${JSON.stringify(r.schema)}` : "";
  const messages = [
    ...(r.system || schemaNote ? [{ role: "system" as const, content: (r.system ?? "") + schemaNote }] : []),
    ...(r.history ?? []).map((h) => ({ role: h.role === "model" ? ("assistant" as const) : ("user" as const), content: h.text })),
    { role: "user" as const, content: r.prompt },
  ];
  const go = (temperature: number, extra?: string) =>
    openGenerate({ messages: extra ? [...messages, { role: "user", content: extra }] : messages, temperature, signal: r.signal, onText: r.schema ? undefined : r.onText }).catch((e) => {
      if (e?.name === "AbortError") throw new GeminiError("aborted", "aborted");
      throw new OpenModelError(e?.kind ?? "other", e?.message ?? String(e));
    });
  let out = await go(r.temperature ?? 0.7);
  if (!r.schema) return out;
  for (let i = 0; ; i++) {
    const j = out.slice(out.indexOf("{"), out.lastIndexOf("}") + 1);
    try {
      JSON.parse(j);
      r.onText?.(j);
      return j;
    } catch {
      if (i) throw new SyntaxError("json");
      out = await go(0.2, "That was not valid JSON. Reply again with only the JSON object.");
    }
  }
}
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
export function useAi({ device, open = device }: { device: boolean; open?: boolean }) {
  const key = useGeminiKey();
  const om = useOpenModel();
  useEffect(() => {
    if (open) initOpenModel();
  }, [open]);
  const lang = pageLang();
  const lmOpts = useMemo(() => (device ? { expectedInputs: [{ type: "text", languages: [lang] }], expectedOutputs: [{ type: "text", languages: [lang] }] } : null), [device, lang]);
  const lm = useAiModel("LanguageModel", lmOpts);
  const [pref, setPrefState] = useState<EngineId | null>(null);
  useEffect(() => {
    try {
      const v = localStorage.getItem(ENGINE_PREF);
      if (isEngine(v)) setPrefState(v);
    } catch {}
  }, []);
  const setEngine = useCallback((e: EngineId) => {
    setPrefState(e);
    try {
      localStorage.setItem(ENGINE_PREF, e);
    } catch {}
  }, []);

  const deviceOk = device && isReady(lm.state);
  const openSaved = om.saved.includes(om.model) || om.phase === "ready";
  const engine: EngineId = pickEngine(pref, { device, open, deviceOk, deviceChecking: device && lm.state === "checking", openSaved, key: key.has });
  const ready = engine === "device" ? deviceOk : engine === "open" ? openSaved : key.has;

  const run = useCallback(
    async (r: RunReq): Promise<string> => {
      if (engine === "open") return runOpen(r);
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

  return { engine, setEngine, ready, device, open, lm, key, run };
}
export type Ai = ReturnType<typeof useAi>;

/**
 * Which engine a tool uses: the remembered choice when it is available here; otherwise Chrome's built-in model when
 * ready, a downloaded open model, a saved Gemini key, and finally the open model (free, offers the download).
 */
function pickEngine(pref: EngineId | null, a: { device: boolean; open: boolean; deviceOk: boolean; deviceChecking: boolean; openSaved: boolean; key: boolean }): EngineId {
  if (pref === "device" && a.device) return "device";
  if (pref === "open" && a.open) return "open";
  if (pref === "gemini") return "gemini";
  if (a.deviceOk || a.deviceChecking) return "device";
  if (a.open && a.openSaved) return "open";
  if (a.key) return "gemini";
  return a.open ? "open" : "gemini";
}

/** A friendly message for any error from either engine; null when the user cancelled. */
export function aiErrorText(e: unknown, t: T): string | null {
  if (e instanceof OpenModelError) return openErrText(e.kind, panelStrings(), openMb(), e.message);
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

/** Engine picker (this device / open model / Gemini) plus the status of the chosen engine. */
export function AiEngine({ ai, t, c, className }: { ai: Ai; t: T; c?: T; className?: string }) {
  const open = ai.open && !!c;
  const options = [
    ...(ai.device ? [{ value: "device" as EngineId, label: t.engDevice }] : []),
    ...(open ? [{ value: "open" as EngineId, label: c!.omEngine }] : []),
    { value: "gemini" as EngineId, label: t.engGemini },
  ];
  const hint = ai.engine === "device" ? t.engDeviceHint : ai.engine === "open" && c ? c.omHint : t.engGeminiHint;
  return (
    <div className={cn("space-y-3", className)}>
      {options.length > 1 && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <Segmented label={t.engLabel} showLabel size="sm" value={ai.engine} onChange={ai.setEngine} options={options} />
          <p className="text-xs text-text-tertiary">{hint}</p>
        </div>
      )}
      {ai.engine === "device" ? (
        <AiStatus t={t} apis={["LanguageModel"]} state={ai.lm.state} progress={ai.lm.progress} onDownload={() => ai.lm.get().catch(() => {})} />
      ) : ai.engine === "open" && c ? (
        <OpenModelPanel c={c} />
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
 * More engines for tools that already use Chrome's built-in AI their own way (ai-writer, paragraph-rewriter,
 * text-summarizer, speech-to-text): the free open model (text tools only) and Gemini with the user's key.
 * `deviceReady` / `deviceChecking` describe the tool's own on-device engine; the choice is shared with useAi
 * through the same remembered preference. `on` is true when the tool should call `run()` instead of its own engine.
 */
export function useGeminiChoice(deviceReady: boolean, deviceChecking = false, open = false) {
  const key = useGeminiKey();
  const om = useOpenModel();
  useEffect(() => {
    if (open) initOpenModel();
  }, [open]);
  const [pref, setPrefState] = useState<EngineId | null>(null);
  useEffect(() => {
    try {
      const v = localStorage.getItem(ENGINE_PREF);
      if (isEngine(v)) setPrefState(v);
    } catch {}
  }, []);
  const setEngine = useCallback((e: EngineId) => {
    setPrefState(e);
    try {
      localStorage.setItem(ENGINE_PREF, e);
    } catch {}
  }, []);
  const openSaved = om.saved.includes(om.model) || om.phase === "ready";
  const engine = pickEngine(pref, { device: true, open, deviceOk: deviceReady, deviceChecking, openSaved, key: key.has });
  const on = engine !== "device";
  const run = useCallback(
    async (r: Omit<RunReq, "parts"> & { parts?: Part[] }) => {
      if (engine === "open") return runOpen(r);
      if (!hasStoredKey()) throw new GeminiError("badKey", "no key");
      return generate({ key: USE_VAULT, model: getModel(), system: r.system, parts: [{ text: r.prompt }, ...(r.parts ?? [])], history: r.history, schema: r.schema, temperature: r.temperature, signal: r.signal, onText: r.onText });
    },
    [engine],
  );
  const ready = engine === "device" ? deviceReady : engine === "open" ? openSaved : key.has;
  return { on, engine, setEngine, has: key.has, open, ready, run };
}
export type GeminiChoice = ReturnType<typeof useGeminiChoice>;

/** Engine toggle for those tools: the tool's own device status as children, the open model, or the key panel. */
export function GeminiSwitch({ g, t, c, children, deviceLabel }: { g: GeminiChoice; t: T; c?: T; children: React.ReactNode; deviceLabel?: string }) {
  const open = g.open && !!c;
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
            { value: "device" as EngineId, label: deviceLabel ?? t.engDevice },
            ...(open ? [{ value: "open" as EngineId, label: c!.omEngine }] : []),
            { value: "gemini" as EngineId, label: t.engGemini },
          ]}
        />
        <p className="text-xs text-text-tertiary">{g.engine === "open" && c ? c.omHint : g.on ? t.engGeminiHint : t.engDeviceHint}</p>
      </div>
      {g.engine === "open" && c ? <OpenModelPanel c={c} /> : g.on ? <KeyPanel t={t} /> : children}
    </div>
  );
}
