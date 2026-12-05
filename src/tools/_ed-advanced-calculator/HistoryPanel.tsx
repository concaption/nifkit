"use client";
// History of committed calculations: copy, reuse in the worksheet, remove, clear.
import { Close, CornerDownLeft, Copy, Trash2 } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { copyText } from "../kit";
import { useCalc } from "./ctx";
import type { HistoryItem } from "./store";

export function HistoryPanel({ items, onClear, onRemove, onClose }: { items: HistoryItem[]; onClear: () => void; onRemove: (id: string) => void; onClose: () => void }) {
  const { t, sendToSheet, notify } = useCalc();
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex h-10 shrink-0 items-center gap-1 border-b border-border px-2">
        <h2 className="me-auto text-[13px] font-semibold text-text-primary">{t.history}</h2>
        <Button size="sm" variant="ghost" onClick={onClear} disabled={!items.length}>
          {t.clearHistory}
        </Button>
        <IconButton label={t.closePanel} size="sm" onClick={onClose}>
          <Close size={15} aria-hidden="true" />
        </IconButton>
      </div>
      {items.length === 0 ? (
        <p className="p-3 text-[12.5px] text-text-tertiary">{t.historyEmpty}</p>
      ) : (
        <ul className="min-h-0 flex-1 divide-y divide-border/70 overflow-y-auto">
          {items.map((h) => (
            <li key={h.id} className="group space-y-0.5 px-3 py-2">
              <div className="flex items-center gap-1">
                <span className="me-auto rounded bg-surface-section px-1.5 text-[10.5px] text-text-tertiary">{t["mode_" + h.source]}</span>
                {["scientific", "equations", "units"].includes(h.source) && (
                <IconButton
                  label={t.reuse}
                  size="sm"
                  onClick={() => {
                    sendToSheet(h.expr);
                    notify(t.reused);
                  }}
                >
                  <CornerDownLeft size={14} aria-hidden="true" />
                </IconButton>
                )}
                <IconButton label={t.copyResult} size="sm" onClick={() => copyText(h.result)}>
                  <Copy size={14} aria-hidden="true" />
                </IconButton>
                <IconButton label={t.removeItem} size="sm" variant="danger" onClick={() => onRemove(h.id)}>
                  <Trash2 size={14} aria-hidden="true" />
                </IconButton>
              </div>
              <p className="break-all font-mono text-[12.5px] text-text-secondary" dir="ltr">
                {h.expr}
              </p>
              <p className="break-all font-mono text-[13px] font-semibold text-text-primary" dir="ltr">
                = {h.result}
              </p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
