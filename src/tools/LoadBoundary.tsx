"use client";
// Catches a tool whose code could not load (offline and never downloaded, or a deploy replaced the chunk)
// and offers a retry instead of a broken page.
import { Component, type ReactNode } from "react";
import { WifiOff } from "@/components/icons";
import type { Common } from "./kit";

export default class LoadBoundary extends Component<{ c: Common; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError(err: unknown) {
    // Only loading failures; real tool bugs still surface as errors.
    const msg = String((err as Error)?.message ?? err);
    if (/chunk|loading|import|fetch|network/i.test(msg) || (err as Error)?.name === "ChunkLoadError") return { failed: true };
    throw err;
  }
  render() {
    if (!this.state.failed) return this.props.children;
    const { c } = this.props;
    return (
      <div className="panel flex flex-col items-center gap-3 py-12 text-center">
        <WifiOff size={26} className="text-text-secondary" aria-hidden="true" />
        <p className="max-w-md text-[14.5px] leading-6 text-text-secondary">{c.toolNotDownloaded}</p>
        <button type="button" onClick={() => location.reload()} className="rounded-xl border border-border bg-surface-card px-4 py-2 text-sm font-medium text-text-primary shadow-xs hover:border-border-hover">
          {c.tryAgain}
        </button>
      </div>
    );
  }
}
