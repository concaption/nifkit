"use client";
// "Choose pages" dialog: page thumbnails with All / Odd / Even / None and a range field. Returns a range string,
// "" when every page is picked. t needs: choosePages, close, cancel, done, selectedCount, pageN, pageRange,
// selectAll, selectNone, odd, even, badRange.
import { useState } from "react";
import Modal from "@/components/Modal";
import { Button } from "@/components/ui/Button";
import { fmt } from "../kit";
import { formatRanges, tryRanges } from "./core";
import { PagePicker } from "./PagePicker";
import { usePdfjs, useThumbs } from "./pages";

export function PickPagesModal({ bytes, total, range, t, onClose, onSave }: { bytes: Uint8Array; total: number; range: string; t: Record<string, string>; onClose: () => void; onSave: (r: string) => void }) {
  const { doc } = usePdfjs(bytes);
  const thumbs = useThumbs(doc, 140);
  const [sel, setSel] = useState(() => new Set(tryRanges(range, total) ?? []));
  return (
    <Modal
      open
      wide
      onClose={onClose}
      title={t.choosePages}
      closeLabel={t.close}
      footer={
        <>
          <span className="me-auto text-sm tabular-nums text-text-secondary">{fmt(t.selectedCount, { n: sel.size, total })}</span>
          <Button variant="ghost" onClick={onClose}>
            {t.cancel}
          </Button>
          <Button
            disabled={!sel.size}
            onClick={() => {
              onSave(sel.size === total ? "" : formatRanges([...sel]));
              onClose();
            }}
          >
            {t.done}
          </Button>
        </>
      }
    >
      <PagePicker total={total} thumbs={thumbs} selected={sel} onChange={setSel} t={{ ...t, page: t.pageN, pagesLabel: t.pageRange }} label={t.pageRange} />
    </Modal>
  );
}

