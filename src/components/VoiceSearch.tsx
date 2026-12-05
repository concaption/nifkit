"use client";
// Mic button for the search palette: speak a tool name, the words fill the search box.
// On-device recognition when the browser has it; otherwise the user is told that the browser's own speech
// service (Google, Apple...) will hear the audio, and asked once before it is used. Nifkit never gets the audio.
import { useCallback, useEffect, useRef, useState } from "react";
import { Mic } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { installVoice, listen, speechLang, voiceMode, voiceSupported, type VoiceError } from "@/lib/voice";
import { track } from "@/lib/analytics";

export type VoiceUi = {
  voiceSearch: string;
  voiceStop: string;
  voiceListening: string;
  voiceDownloading: string;
  voiceCloudNote: string;
  voiceCloudOk: string;
  voiceCancel: string;
  voiceDenied: string;
  voiceNothing: string;
  voiceFailed: string;
};

const OK_KEY = "nifkit:voice-cloud-ok";
const cloudOk = () => {
  try {
    return localStorage.getItem(OK_KEY) === "1";
  } catch {
    return false;
  }
};

export default function VoiceSearch({ locale, ui, onText, autoStart }: { locale: string; ui: VoiceUi; onText: (text: string, final: boolean) => void; autoStart?: boolean }) {
  const [supported, setSupported] = useState(false);
  const [state, setState] = useState<"idle" | "listening" | "downloading" | "ask">("idle");
  const [note, setNote] = useState("");
  const stop = useRef<(() => void) | null>(null);
  const started = useRef(false);
  const lang = speechLang(locale);

  useEffect(() => setSupported(voiceSupported()), []);
  useEffect(() => () => stop.current?.(), []);

  const run = useCallback(
    (local: boolean) => {
      setNote("");
      setState("listening");
      stop.current = listen({
        lang,
        local,
        onText,
        onEnd: (err?: VoiceError) => {
          stop.current = null;
          setState("idle");
          if (err) setNote(err === "denied" ? ui.voiceDenied : err === "nothing" ? ui.voiceNothing : ui.voiceFailed);
          // Only how it ran and whether it worked; never what was said.
          track("Voice Search", { mode: local ? "local" : "cloud", result: err ?? "ok" });
        },
      });
    },
    [lang, onText, ui],
  );

  const start = useCallback(async () => {
    if (state === "listening") return stop.current?.();
    const mode = await voiceMode(lang);
    if (mode === "local") return run(true);
    if (mode === "download") {
      setState("downloading");
      if (await installVoice(lang)) return run(true);
      setState("idle");
    }
    if (cloudOk()) return run(false);
    setState("ask");
  }, [state, lang, run]);

  useEffect(() => {
    if (autoStart && supported && !started.current) {
      started.current = true;
      start();
    }
  }, [autoStart, supported, start]);

  if (!supported) return null;
  const listening = state === "listening";
  return (
    <>
      <button
        type="button"
        onClick={start}
        aria-label={listening ? ui.voiceStop : ui.voiceSearch}
        title={listening ? ui.voiceStop : ui.voiceSearch}
        aria-pressed={listening}
        className={`grid h-9 w-9 shrink-0 place-items-center rounded-lg transition-colors focus-visible:shadow-focus focus-visible:outline-none ${listening ? "bg-brand-primary text-white motion-safe:animate-pulse" : "text-text-tertiary hover:bg-surface-section hover:text-text-primary"}`}
      >
        <Mic size={18} aria-hidden="true" />
      </button>
      {(state !== "idle" || note) && (
        <div className="absolute inset-x-0 top-full z-10 border-b border-border bg-surface-card px-4 py-2.5 text-[13px] text-text-secondary" role="status" aria-live="polite">
          {state === "listening" && ui.voiceListening}
          {state === "downloading" && ui.voiceDownloading}
          {state === "idle" && note}
          {state === "ask" && (
            <div className="space-y-2">
              <p className="text-pretty">{ui.voiceCloudNote}</p>
              <div className="flex gap-2">
                <Button
                  size="sm"
                  onClick={() => {
                    try {
                      localStorage.setItem(OK_KEY, "1");
                    } catch {}
                    run(false);
                  }}
                >
                  {ui.voiceCloudOk}
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setState("idle")}>
                  {ui.voiceCancel}
                </Button>
              </div>
            </div>
          )}
        </div>
      )}
    </>
  );
}
