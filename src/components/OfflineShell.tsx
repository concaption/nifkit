"use client";
// The offline shell. The service worker serves this page for any page that was never saved, keeping the URL,
// so a tool can still open offline: it reads the slug from the address, loads that pack's strings (saved by
// offline mode) and renders the tool. Anything else gets a short "not saved" panel.
import { useEffect, useState } from "react";
import ToolLoader from "@/tools/ToolLoader";
import ToolIcon from "@/components/ToolIcon";
import OfflineNotice from "@/components/OfflineNotice";
import { Button } from "@/components/ui/Button";
import { WifiOff } from "@/components/icons";
import { toolBySlug } from "@/lib/tools";
import { needsNetwork } from "@/lib/tool-meta";

type Ui = Record<string, string>;
type ToolText = { name: string; desc: string; t?: Record<string, string> };
type View = { kind: "loading" } | { kind: "tool"; slug: string; category: string; text: ToolText } | { kind: "missing" };

export default function OfflineShell({ locale, ui, common }: { locale: string; ui: Ui; common: Record<string, string> }) {
  const [view, setView] = useState<View>({ kind: "loading" });
  useEffect(() => {
    const seg = location.pathname.split("/").filter(Boolean);
    // Opened directly while online: nothing to show here.
    if (seg[1] === "offline" && navigator.onLine) return location.replace(`/${locale}/`);
    const meta = seg.length === 2 ? toolBySlug(seg[1]) : undefined;
    if (!meta) return setView({ kind: "missing" });
    fetch(`/${locale}/strings/${meta.pack}.json`)
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((all: Record<string, ToolText>) => {
        const text = all[meta.slug];
        if (!text) throw new Error();
        document.title = `${text.name} | Nifkit`;
        setView({ kind: "tool", slug: meta.slug, category: meta.category, text });
      })
      .catch(() => setView({ kind: "missing" }));
  }, [locale]);

  if (view.kind === "loading") return <div className="min-h-[60vh]" aria-busy="true" />;
  if (view.kind === "tool")
    return (
      <>
        <section className="flex items-start gap-4 pb-6 pt-10">
          <ToolIcon slug={view.slug} category={view.category as never} size="lg" />
          <div className="min-w-0 flex-1">
            <h1 className="text-[28px] font-semibold leading-9 tracking-tight text-text-primary">{view.text.name}</h1>
            <p className="mt-1 max-w-2xl text-[15px] leading-6 text-text-secondary">{view.text.desc}</p>
          </div>
        </section>
        {needsNetwork(view.slug) && <OfflineNotice text={ui.offlineNeedsNetwork} />}
        <ToolLoader slug={view.slug} t={view.text.t ?? {}} c={common} />
      </>
    );
  return (
    <div className="mx-auto flex min-h-[60vh] max-w-md flex-col items-center justify-center py-16 text-center">
      <span className="flex h-14 w-14 items-center justify-center rounded-2xl border border-border bg-surface-card text-text-secondary">
        <WifiOff size={26} aria-hidden="true" />
      </span>
      <h1 className="mt-5 text-[22px] font-semibold tracking-tight text-text-primary">{ui.offlineTitle}</h1>
      <p className="mt-2 text-[14.5px] leading-6 text-text-secondary">{ui.offlineNotSaved}</p>
      <div className="mt-6 flex flex-wrap justify-center gap-2">
        <Button variant="primary" onClick={() => location.reload()}>
          {ui.offlineRetry}
        </Button>
        <a href={`/${locale}/`} className="inline-flex items-center rounded-xl border border-border bg-surface-card px-4 py-2.5 text-sm font-medium text-text-primary shadow-xs hover:border-border-hover">
          {ui.allTools}
        </a>
      </div>
      <a href={`/${locale}/settings/#s-offline-mode`} className="mt-4 text-[13px] text-text-secondary underline underline-offset-2 hover:text-text-primary">
        {ui.offlineTurnOn}
      </a>
    </div>
  );
}
