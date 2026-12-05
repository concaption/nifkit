"use client";
import { useState } from "react";
import { ArchiveError, openArchive, type Archive } from "./archive";

/** Open an archive file and expose loading/error state. Error strings come from the tool's t. */
export function useArchive(t: Record<string, string>) {
  const [file, setFile] = useState<File | null>(null);
  const [arc, setArc] = useState<Archive | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const open = async (f: File) => {
    setFile(f);
    setArc(null);
    setErr(null);
    setBusy(true);
    try {
      setArc(await openArchive(f));
    } catch (e) {
      const code = e instanceof ArchiveError ? e.code : "corrupt";
      setErr(code === "encrypted" ? t.errEncrypted : code === "unsupported" ? t.errUnsupported : t.errCorrupt);
    } finally {
      setBusy(false);
    }
  };
  return { file, arc, busy, err, open, reset: () => (setFile(null), setArc(null), setErr(null)) };
}

export const ARCHIVE_ACCEPT = ".zip,.jar,.apk,.docx,.xlsx,.pptx,.odt,.ods,.odp,.epub,.xpi,.ipa,.kmz,.whl,.nupkg,.vsix,.tar,.tgz,.gz,.tar.gz,application/zip,application/x-tar,application/gzip";
