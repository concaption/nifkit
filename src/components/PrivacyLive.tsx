"use client";
// Live parts of the privacy page: storage used + erase, offline status, and which browser features are available.
// Everything is read locally; nothing is reported anywhere.
import { useEffect, useState } from "react";
import { Check, Close, Trash2, Settings } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { eraseAllLocalData } from "@/lib/erase";
import { fmtBytes } from "@/lib/recent-files";

type Ui = Record<string, string>;

export function StorageStatus({ ui, locale }: { ui: Ui; locale: string }) {
  const [est, setEst] = useState<{ usage: number; quota: number } | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [erased, setErased] = useState(false);
  useEffect(() => {
    navigator.storage?.estimate?.().then((e) => setEst({ usage: e.usage ?? 0, quota: e.quota ?? 0 })).catch(() => {});
  }, []);
  async function erase() {
    await eraseAllLocalData();
    setErased(true);
    setConfirm(false);
    setTimeout(() => location.reload(), 900);
  }
  const pct = est && est.quota ? Math.max(0.5, Math.min(100, (est.usage / est.quota) * 100)) : 0;
  return (
    <div className="mt-4 rounded-2xl border border-border bg-surface-card p-4">
      {est && (
        <>
          <p className="text-[14px] text-text-primary">
            <span className="font-semibold">{ui.privUsed.replace("{used}", fmtBytes(est.usage))}</span>{" "}
            {est.quota > 0 && <span className="text-text-secondary">{ui.privQuota.replace("{quota}", fmtBytes(est.quota))}</span>}
          </p>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-surface-section" aria-hidden="true">
            <div className="h-full rounded-full bg-brand-primary" style={{ width: `${pct}%` }} />
          </div>
        </>
      )}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        {erased ? (
          <span className="inline-flex items-center gap-1.5 text-[13px] font-medium text-semantic-success" role="status">
            <Check size={15} aria-hidden="true" />
            {ui.erased}
          </span>
        ) : confirm ? (
          <>
            <span className="text-[13px] text-text-primary">{ui.eraseConfirm}</span>
            <Button variant="secondary" size="sm" onClick={() => setConfirm(false)}>
              {ui.cancel}
            </Button>
            <Button variant="danger" size="sm" className="gap-1.5" onClick={erase}>
              <Trash2 size={14} aria-hidden="true" />
              {ui.setErase}
            </Button>
          </>
        ) : (
          <>
            <Button variant="danger" size="sm" className="gap-1.5" onClick={() => setConfirm(true)}>
              <Trash2 size={14} aria-hidden="true" />
              {ui.setErase}
            </Button>
            <a
              href={`/${locale}/settings/`}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[13px] font-medium text-text-secondary hover:bg-surface-section hover:text-text-primary focus-visible:shadow-focus focus-visible:outline-none"
            >
              <Settings size={14} aria-hidden="true" />
              {ui.privManage}
            </a>
          </>
        )}
      </div>
    </div>
  );
}

export function OfflineStatus({ ui }: { ui: Ui }) {
  const [state, setState] = useState<"ready" | "pending" | "no" | null>(null);
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return setState("no");
    if (navigator.serviceWorker.controller) return setState("ready");
    setState("pending");
    const on = () => navigator.serviceWorker.controller && setState("ready");
    navigator.serviceWorker.addEventListener("controllerchange", on);
    return () => navigator.serviceWorker.removeEventListener("controllerchange", on);
  }, []);
  if (!state) return <p className="text-[14px] text-text-secondary">&nbsp;</p>;
  const text = { ready: ui.privOfflineReady, pending: ui.privOfflinePending, no: ui.privOfflineNo }[state];
  return (
    <p className="flex items-start gap-2 text-[14px] leading-6 text-text-secondary">
      <span className={`mt-2 h-2 w-2 shrink-0 rounded-full ${state === "ready" ? "bg-semantic-success" : state === "pending" ? "bg-semantic-warning" : "bg-text-muted"}`} aria-hidden="true" />
      {text}
    </p>
  );
}

function canEncode(type: string) {
  try {
    const c = document.createElement("canvas");
    c.width = c.height = 1;
    return c.toDataURL(type).startsWith(`data:${type}`);
  } catch {
    return false;
  }
}

const CAPS: [string, () => boolean][] = [
  ["capWorkers", () => typeof Worker !== "undefined"],
  ["capWasm", () => typeof WebAssembly === "object"],
  ["capOffscreen", () => typeof OffscreenCanvas !== "undefined"],
  ["capCrypto", () => !!globalThis.crypto?.subtle],
  ["capWebp", () => canEncode("image/webp")],
  ["capAvif", () => canEncode("image/avif")],
  ["capFsa", () => "showSaveFilePicker" in window],
];

export function BrowserCaps({ ui }: { ui: Ui }) {
  const [caps, setCaps] = useState<Record<string, boolean> | null>(null);
  useEffect(() => setCaps(Object.fromEntries(CAPS.map(([k, f]) => [k, f()]))), []);
  return (
    <ul className="mt-4 divide-y divide-border overflow-hidden rounded-2xl border border-border bg-surface-card">
      {CAPS.map(([k]) => {
        const ok = caps?.[k];
        return (
          <li key={k} className="flex items-center justify-between gap-3 px-4 py-3 text-[14px]">
            <span className="text-text-primary">{ui[k]}</span>
            {caps && (
              <span className={`inline-flex shrink-0 items-center gap-1 text-[12.5px] font-medium ${ok ? "text-semantic-success" : "text-text-muted"}`}>
                {ok ? <Check size={14} aria-hidden="true" /> : <Close size={14} aria-hidden="true" />}
                {ok ? ui.privCapYes : ui.privCapNo}
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}
