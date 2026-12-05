"use client";
// Registers the service worker (production only) and shows an "Install app" button when the browser offers installation.
import { useEffect, useState } from "react";
import { Download } from "@/components/icons";

type PromptEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };

export default function AppInstall({ label }: { label: string }) {
  const [prompt, setPrompt] = useState<PromptEvent | null>(null);
  useEffect(() => {
    if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
      // Offline mode keeps itself current with new deploys (the worker checks at most hourly).
      navigator.serviceWorker.ready.then((r) => r.active?.postMessage({ type: "offline-sync", locale: location.pathname.split("/")[1] })).catch(() => {});
    }
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setPrompt(e as PromptEvent);
    };
    const onInstalled = () => setPrompt(null);
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);
  if (!prompt) return null;
  return (
    <button
      type="button"
      onClick={async () => {
        await prompt.prompt();
        await prompt.userChoice.catch(() => null);
        setPrompt(null);
      }}
      className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-surface-card px-2.5 text-[12.5px] font-medium text-text-primary shadow-xs transition-colors hover:border-border-hover focus-visible:shadow-focus focus-visible:outline-none"
    >
      <Download size={14} aria-hidden="true" />
      {label}
    </button>
  );
}
