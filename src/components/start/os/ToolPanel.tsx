"use client";
// "Open here": a tool in a side panel without leaving the Start page. Loads only that tool: its pack's strings
// (/<locale>/strings/<pack>.json, the same file offline mode saves) and its component through ToolLoader
// (itself a lazy chunk; each tool in it is its own chunk).
import dynamic from "next/dynamic";
import Link from "next/link";
import { Component, useEffect, useState, type ReactNode } from "react";
import { ArrowUpRight } from "@/components/icons";
import ToolIcon from "@/components/ToolIcon";
import { CloseButton } from "@/components/ui/IconButton";
import { rememberTool } from "@/components/CommandPalette";
import Sheet from "./Sheet";
import { useOS } from "./context";

// NIFKIT_START_LITE=1 (dev server only) leaves ToolLoader out: it pulls all ~1,700 tool chunks into the dev
// compile of /start, which runs out of memory on small machines. Webpack folds the constant, so production is unchanged.
const ToolLoader = process.env.NEXT_PUBLIC_NIFKIT_START_LITE
  ? () => <p className="text-[13px] text-text-tertiary">Tool panel disabled (NEXT_PUBLIC_NIFKIT_START_LITE).</p>
  : dynamic(() => import("@/tools/ToolLoader"), { ssr: false, loading: () => <Loading /> });
function Loading() {
  return (
    <div className="space-y-4" aria-busy="true">
      <div className="skeleton h-12 rounded-xl" />
      <div className="skeleton h-64 rounded-2xl" />
    </div>
  );
}

class Boundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

type Text = { name: string; desc: string; t?: Record<string, string> };

export default function ToolPanel({ slug, common, onClose }: { slug: string | null; common: Record<string, string>; onClose: () => void }) {
  const { tool, ui, locale } = useOS();
  const [text, setText] = useState<Text | null>(null);
  const [failed, setFailed] = useState(false);
  const t = slug ? tool(slug) : undefined;
  useEffect(() => {
    if (!slug) return;
    setText(null);
    setFailed(false);
    let live = true;
    import("@/lib/tools")
      .then(({ toolBySlug }) => {
        const meta = toolBySlug(slug);
        if (!meta) throw new Error("unknown");
        return fetch(`/${locale}/strings/${meta.pack}.json`);
      })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((all: Record<string, Text>) => {
        if (!live) return;
        if (!all[slug]) throw new Error("missing");
        setText(all[slug]);
        rememberTool(slug);
      })
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [slug, locale]);
  const fail = (
    <p className="rounded-xl border border-border bg-surface-section p-4 text-[13.5px] text-text-secondary" role="alert">
      {ui.startPanelFailed}{" "}
      <Link href={`/${locale}/${slug}/`} prefetch={false} className="font-medium text-brand-primary hover:underline">
        {ui.startOpenFull}
      </Link>
    </p>
  );
  return (
    <Sheet open={!!slug} onClose={onClose} label={t?.name ?? text?.name ?? ui.startOpenHere} kind="side">
      <div className="flex items-start gap-3 border-b border-border px-5 py-3.5">
        {t && <ToolIcon slug={t.slug} category={t.category} size="md" />}
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-[17px] font-semibold leading-7 text-text-primary">{text?.name ?? t?.name}</h2>
          <p className="line-clamp-1 text-[13px] text-text-secondary">{text?.desc ?? t?.desc}</p>
        </div>
        <Link href={`/${locale}/${slug}/`} prefetch={false} className="inline-flex h-9 shrink-0 items-center gap-1 rounded-xl px-2.5 text-[13px] font-medium text-text-secondary hover:bg-surface-section hover:text-text-primary focus-visible:shadow-focus focus-visible:outline-none touch:h-11">
          <span className="max-sm:sr-only">{ui.startOpenFull}</span>
          <ArrowUpRight size={15} aria-hidden="true" className="rtl:-scale-x-100" />
        </Link>
        <CloseButton onClick={onClose} label={ui.startClose} />
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-5" data-autofocus tabIndex={-1}>
        {failed ? fail : !text || !slug ? <Loading /> : (
          <Boundary fallback={fail}>
            <ToolLoader slug={slug} t={text.t ?? {}} c={common} />
          </Boundary>
        )}
      </div>
    </Sheet>
  );
}
