"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/Button";
import { Key } from "@/components/icons";
import { Controls, ErrorText, Output, type Common } from "../kit";
import { generateKeyPair, supportsEd25519, UnsupportedError, type KeyAlg, type KeyOut } from "./keys";

export type KeyFile = { label: string; value: string; filename: string; rows?: number };

/** Shared shell: controls, a Generate button, then the chosen outputs. */
export function useKeyGen() {
  const [key, setKey] = useState<KeyOut | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [ed, setEd] = useState(true);
  const [ready, setReady] = useState(false);
  const [usedComment, setUsedComment] = useState("");
  useEffect(() => {
    supportsEd25519().then((ok) => {
      setEd(ok);
      setReady(true);
    });
  }, []);
  const run = async (alg: KeyAlg, comment: string, msgs: { unsupported: string; failed: string }) => {
    setBusy(true);
    setErr(null);
    try {
      setKey(await generateKeyPair(alg, comment.trim()));
      setUsedComment(comment.trim());
    } catch (e) {
      setKey(null);
      setErr(e instanceof UnsupportedError ? msgs.unsupported : msgs.failed);
    } finally {
      setBusy(false);
    }
  };
  return { key, busy, err, ed, ready, usedComment, run, setKey };
}

/** Generate one key as soon as Ed25519 support is known, so the page shows a result on arrival.
 *  `blocked` holds it back while the tool is still swapping an unsupported default. */
export function useAutoGenerate(g: ReturnType<typeof useKeyGen>, blocked: boolean, start: () => void) {
  const done = useRef(false);
  useEffect(() => {
    if (!g.ready || blocked || done.current) return;
    done.current = true;
    start();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [g.ready, blocked]);
}

export function KeyGenShell({ controls, onGenerate, busy, err, label, children, slowHint, staleHint }: { controls: ReactNode; onGenerate: () => void; busy: boolean; err: string | null; label: string; children: ReactNode; slowHint?: string; staleHint?: string | false }) {
  return (
    <div className="space-y-4">
      <Controls>
        {controls}
        <Button className="gap-1.5" onClick={onGenerate} isLoading={busy}>
          <Key size={16} aria-hidden="true" />
          {label}
        </Button>
      </Controls>
      {busy && slowHint && <p className="text-xs text-text-tertiary">{slowHint}</p>}
      {!busy && staleHint && <p className="text-sm text-semantic-warning">{staleHint}</p>}
      <ErrorText msg={err} />
      {children}
    </div>
  );
}

export function KeyFiles({ files, c }: { files: KeyFile[]; c: Common }) {
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {files.map((f) => (
        <Output key={f.label} label={f.label} value={f.value} filename={f.filename} c={c} rows={f.rows ?? Math.min(14, f.value.split("\n").length + 1)} />
      ))}
    </div>
  );
}
