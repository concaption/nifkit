"use client";
import { useState } from "react";
import { Download, Lock } from "@/components/icons";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { ErrorText, MoreOptions, FileDrop, fmt, formatBytes, download, type ToolProps } from "./kit";
import { pdfBlob } from "./_pdf/core";
import { PasswordError } from "./_pdf/decrypt";
import { imageToPdfBytes } from "./_pdf/images";
import { isPdf, readPdf } from "./_pdf/PdfFile";
import { sampleImages, samplePdf } from "./_pdf/sample";
import { WorkspaceView, useWorkspace } from "./_pdf/workspace";

type Locked = { name: string; raw: Uint8Array; pw: string; wrong: boolean };

const studioSample = async () => [await samplePdf({ title: "Proposal", pages: 3 }), await samplePdf({ title: "Invoice", pages: 1, hue: 150 }), ...(await sampleImages(1))];

export default function PdfStudio({ t, c }: ToolProps) {
  const ws = useWorkspace();
  const [locked, setLocked] = useState<Locked[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [name, setName] = useState("document");
  const [title, setTitle] = useState("");
  const [author, setAuthor] = useState("");

  const add = async (files: File[]) => {
    setErr("");
    setBusy(true);
    const at = ws.sel.sel.size ? ws.pages.findIndex((p) => p.key === [...ws.sel.sel].pop()) + 1 : undefined;
    let pos = at;
    let named = false;
    for (const f of files) {
      try {
        let bytes: Uint8Array;
        if (isPdf(f)) {
          const raw = new Uint8Array(await f.arrayBuffer());
          try {
            bytes = (await readPdf(raw)).bytes;
          } catch (e) {
            if (e instanceof PasswordError) {
              setLocked((l) => [...l, { name: f.name, raw, pw: "", wrong: false }]);
              continue;
            }
            throw e;
          }
        } else if (f.type.startsWith("image/")) bytes = await imageToPdfBytes(f);
        else continue;
        const src = await ws.addPdf(f.name, bytes, pos);
        if (pos !== undefined) pos += src.pages;
        if (ws.sources.length === 0 && !named) {
          named = true;
          if (name === "document") setName(f.name.replace(/\.[^.]+$/, ""));
        }
      } catch {
        setErr(fmt(t.badFile, { name: f.name }));
      }
    }
    setBusy(false);
  };

  const unlock = async (i: number) => {
    const l = locked[i];
    try {
      const { bytes } = await readPdf(l.raw, l.pw);
      await ws.addPdf(l.name, bytes);
      setLocked((x) => x.filter((_, j) => j !== i));
    } catch {
      setLocked((x) => x.map((y, j) => (j === i ? { ...y, wrong: true } : y)));
    }
  };

  const save = async (onlySelected: boolean) => {
    setBusy(true);
    setErr("");
    try {
      const list = onlySelected ? ws.pages.filter((p) => ws.sel.sel.has(p.key)) : ws.pages;
      download(pdfBlob(await ws.build(list, { title, author })), `${(name || "document").trim()}${onlySelected ? "-selected" : ""}.pdf`);
    } catch {
      setErr(t.failed);
    }
    setBusy(false);
  };

  return (
    <div className="space-y-4">
      <FileDrop c={c} multiple compact={ws.pages.length > 0} accept="application/pdf,.pdf,image/*" hint={ws.pages.length ? t.addMoreHint : t.dropHint} onFiles={add} sample={ws.pages.length ? undefined : studioSample} />
      {locked.map((l, i) => (
        <form
          key={l.name + i}
          className="panel flex flex-wrap items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            unlock(i);
          }}
        >
          <p className="flex w-full items-center gap-2 text-sm text-text-secondary">
            <Lock size={15} aria-hidden="true" />
            {fmt(t.lockedFile, { name: l.name })}
          </p>
          <div className="min-w-48 flex-1">
            <Input type="password" label={t.password} value={l.pw} error={l.wrong ? t.wrongPassword : undefined} onChange={(e) => setLocked((x) => x.map((y, j) => (j === i ? { ...y, pw: e.target.value, wrong: false } : y)))} />
          </div>
          <Button type="submit" disabled={!l.pw}>
            {t.unlock}
          </Button>
          <Button type="button" variant="ghost" onClick={() => setLocked((x) => x.filter((_, j) => j !== i))}>
            {c.remove}
          </Button>
        </form>
      ))}
      {ws.sources.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {ws.sources.map((s, i) => (
            <span key={s.id} className="inline-flex max-w-full items-center gap-2 rounded-lg border border-border bg-surface-card px-2 py-1 text-xs text-text-secondary">
              {ws.sources.length > 1 && <Badge variant="brand">{String.fromCharCode(65 + (i % 26))}</Badge>}
              <span className="truncate">{s.name}</span>
              <span className="tabular-nums">{fmt(t.pageCount, { n: s.pages })}</span>
              <span className="tabular-nums">{formatBytes(s.bytes.length)}</span>
            </span>
          ))}
        </div>
      )}
      {ws.pages.length > 0 && (
        <>
          <WorkspaceView ws={ws} t={t} showSource />
          <div className="panel flex flex-wrap items-start justify-end gap-2">
            <MoreOptions c={c} className="me-auto">
              <div className="w-full min-w-48 sm:w-56">
                <Input label={t.fileName} value={name} onChange={(e) => setName(e.target.value)} dir="auto" />
              </div>
              <div className="w-full min-w-48 sm:w-56">
                <Input label={t.docTitle} value={title} onChange={(e) => setTitle(e.target.value)} dir="auto" />
              </div>
              <div className="w-full min-w-48 sm:w-56">
                <Input label={t.docAuthor} value={author} onChange={(e) => setAuthor(e.target.value)} dir="auto" />
              </div>
            </MoreOptions>
            <Button variant="ghost" onClick={ws.reset}>
              {c.clear}
            </Button>
            {ws.sel.sel.size > 0 && (
              <Button variant="secondary" disabled={busy} onClick={() => save(true)}>
                {t.saveSelected}
              </Button>
            )}
            <Button size="lg" className="gap-1.5" isLoading={busy} onClick={() => save(false)}>
              <Download size={16} aria-hidden="true" />
              {t.save}
            </Button>
          </div>
        </>
      )}
      <ErrorText msg={err} />
    </div>
  );
}
