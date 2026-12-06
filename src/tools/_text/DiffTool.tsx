"use client";
// Two-input diff UI shared by text-diff and markdown-diff.
import { useDeferredValue, useEffect, useMemo, useState, type ReactNode } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { ArrowLeftRight } from "@/components/icons";
import { cn } from "@/lib/utils";
import { Check, Controls, DownloadButton, Field, MoreOptions, Segmented, type Common } from "../kit";
import { TextInput } from "./TextInput";
import { inlineDiff, lineRows, unifiedPatch, type Row } from "./diff";

type Mode = "lines" | "words" | "chars";

function Side({ id, label, value, set, c, accept, openLabel }: { id: string; label: string; value: string; set: (s: string) => void; c: Common; accept: string; openLabel: string }) {
  return <TextInput id={id} label={label} value={value} set={set} c={c} accept={accept} openLabel={openLabel} mono />;
}

const rowTone: Record<Row["k"], string> = {
  eq: "",
  add: "bg-semantic-success/10",
  del: "bg-semantic-error/10",
  chg: "bg-semantic-warning/10",
};

function Num({ n }: { n?: number }) {
  return <span className="w-10 shrink-0 select-none pe-2 text-end text-text-muted">{n ?? ""}</span>;
}

export function DiffTool({
  t,
  c,
  initialA = "",
  initialB = "",
  accept = ".txt,text/*",
  extraControls,
  prepare,
  fileExt = "txt",
}: {
  t: Record<string, string>;
  c: Common;
  initialA?: string;
  initialB?: string;
  accept?: string;
  extraControls?: ReactNode;
  prepare?: (s: string) => string;
  fileExt?: string;
}) {
  const [a, setA] = useState(initialA);
  const [b, setB] = useState(initialB);
  const [mode, setMode] = useState<Mode>("lines");
  const [view, setView] = useState<"split" | "unified">("split");
  const [ignoreWs, setIgnoreWs] = useState(false);
  const [ignoreCase, setIgnoreCase] = useState(false);
  const [onlyChanges, setOnlyChanges] = useState(false);
  // Side-by-side needs width; phones start on the unified view, which reads top to bottom.
  useEffect(() => {
    if (window.matchMedia("(max-width: 767px)").matches) setView("unified");
  }, []);
  const da = useDeferredValue(a);
  const db = useDeferredValue(b);

  const norm = useMemo(
    () => (s: string) => {
      let x = ignoreWs ? s.replace(/\s+/g, " ").trim() : s;
      if (ignoreCase) x = x.toLowerCase();
      return x;
    },
    [ignoreWs, ignoreCase],
  );
  const A = prepare ? prepare(da) : da;
  const B = prepare ? prepare(db) : db;

  const rows = useMemo(() => (mode === "lines" ? lineRows(A.split(/\r?\n/), B.split(/\r?\n/), norm) : []), [A, B, mode, norm]);
  const segs = useMemo(() => (mode !== "lines" ? inlineDiff(A, B, mode, ignoreCase ? (s) => s.toLowerCase() : undefined) : []), [A, B, mode, ignoreCase]);

  const added = mode === "lines" ? rows.filter((r) => r.k === "add" || r.k === "chg").length : segs.filter((s) => s.k === "add").reduce((n, s) => n + (mode === "chars" ? [...s.s].length : s.s.trim() ? s.s.split(/\s+/).filter(Boolean).length : 0), 0);
  const removed = mode === "lines" ? rows.filter((r) => r.k === "del" || r.k === "chg").length : segs.filter((s) => s.k === "del").reduce((n, s) => n + (mode === "chars" ? [...s.s].length : s.s.trim() ? s.s.split(/\s+/).filter(Boolean).length : 0), 0);
  const same = mode === "lines" ? rows.every((r) => r.k === "eq") : segs.every((s) => s.k === "eq");
  const shown = onlyChanges ? rows.filter((r, i) => r.k !== "eq" || rows.slice(Math.max(0, i - 2), i + 3).some((x) => x.k !== "eq")) : rows;
  const patch = mode === "lines" && !same ? unifiedPatch(rows, `a.${fileExt}`, `b.${fileExt}`) : "";

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-2">
        <Side id="diff-a" label={t.original} value={a} set={setA} c={c} accept={accept} openLabel={t.openFile} />
        <Side id="diff-b" label={t.changed} value={b} set={setB} c={c} accept={accept} openLabel={t.openFile} />
      </div>
      <Controls>
        <Field label={t.compareBy}>
          <Segmented
            label={t.compareBy}
            value={mode}
            onChange={setMode}
            options={[
              { value: "lines", label: t.lines },
              { value: "words", label: t.words },
              { value: "chars", label: t.chars },
            ]}
          />
        </Field>
        {mode === "lines" && (
          <Field label={t.view}>
            <Segmented
              label={t.view}
              value={view}
              onChange={setView}
              options={[
                { value: "split", label: t.split },
                { value: "unified", label: t.unified },
              ]}
            />
          </Field>
        )}
        {extraControls}
        <Button
          type="button"
          variant="secondary"
          className="gap-1.5"
          onClick={() => {
            setA(b);
            setB(a);
          }}
        >
          <ArrowLeftRight size={15} aria-hidden="true" />
          {t.swap}
        </Button>
        <MoreOptions c={c} className="basis-full">
          {mode === "lines" && <Check label={t.ignoreWs} v={ignoreWs} set={setIgnoreWs} />}
          <Check label={t.ignoreCase} v={ignoreCase} set={setIgnoreCase} />
          {mode === "lines" && <Check label={t.onlyChanges} v={onlyChanges} set={setOnlyChanges} />}
        </MoreOptions>
      </Controls>

      <div className="flex min-h-8 flex-wrap items-center gap-2">
        <div className="flex flex-wrap items-center gap-2" aria-live="polite">
          {same ? (
            <Badge variant="success">{t.identical}</Badge>
          ) : (
            <>
              <Badge variant="success">+{added} {t.added}</Badge>
              <Badge variant="error">-{removed} {t.removed}</Badge>
            </>
          )}
        </div>
        {mode === "lines" && (
          <div className="ms-auto">
            <DownloadButton data={patch} filename="changes.diff" c={c} label={t.downloadPatch} />
          </div>
        )}
      </div>

      {mode !== "lines" ? (
        <div className="panel max-h-[70vh] overflow-auto whitespace-pre-wrap break-words font-mono text-[13px] leading-6" dir="auto">
          {segs.map((s, i) =>
            s.k === "eq" ? (
              <span key={i}>{s.s}</span>
            ) : s.k === "add" ? (
              <ins key={i} className="rounded-sm bg-semantic-success/20 text-text-primary no-underline">
                {s.s}
              </ins>
            ) : (
              <del key={i} className="rounded-sm bg-semantic-error/20 text-text-secondary">
                {s.s}
              </del>
            ),
          )}
        </div>
      ) : view === "split" ? (
        <div className="panel max-h-[70vh] overflow-auto p-0">
          <div className="min-w-[36rem] font-mono text-[13px] leading-6">
            {shown.map((r, i) => (
              <div key={i} className={cn("grid grid-cols-2 border-b border-border last:border-b-0", rowTone[r.k])}>
                <div className={cn("flex min-w-0 border-e border-border", (r.k === "del" || r.k === "chg") && "bg-semantic-error/10")}>
                  <Num n={r.ln} />
                  <span className="min-w-0 flex-1 whitespace-pre-wrap break-words pe-2" dir="auto">
                    {r.k === "chg" ? inlineDiff(r.l!, r.r!, "words").map((s, j) => (s.k === "add" ? null : <span key={j} className={s.k === "del" ? "rounded-sm bg-semantic-error/25" : ""}>{s.s}</span>)) : r.l}
                  </span>
                </div>
                <div className={cn("flex min-w-0", (r.k === "add" || r.k === "chg") && "bg-semantic-success/10")}>
                  <Num n={r.rn} />
                  <span className="min-w-0 flex-1 whitespace-pre-wrap break-words pe-2" dir="auto">
                    {r.k === "chg" ? inlineDiff(r.l!, r.r!, "words").map((s, j) => (s.k === "del" ? null : <span key={j} className={s.k === "add" ? "rounded-sm bg-semantic-success/25" : ""}>{s.s}</span>)) : r.r}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="panel max-h-[70vh] overflow-auto p-0 font-mono text-[13px] leading-6">
          {shown.flatMap((r, i) => {
            const out: ReactNode[] = [];
            if (r.k === "eq")
              out.push(
                <div key={i} className="flex">
                  <Num n={r.ln} />
                  <Num n={r.rn} />
                  <span className="whitespace-pre-wrap break-words" dir="auto">{"  " + r.l}</span>
                </div>,
              );
            if (r.k === "del" || r.k === "chg")
              out.push(
                <div key={i + "d"} className="flex bg-semantic-error/10">
                  <Num n={r.ln} />
                  <Num />
                  <span className="whitespace-pre-wrap break-words" dir="auto">{"- " + r.l}</span>
                </div>,
              );
            if (r.k === "add" || r.k === "chg")
              out.push(
                <div key={i + "a"} className="flex bg-semantic-success/10">
                  <Num />
                  <Num n={r.rn} />
                  <span className="whitespace-pre-wrap break-words" dir="auto">{"+ " + r.r}</span>
                </div>,
              );
            return out;
          })}
        </div>
      )}
    </div>
  );
}
