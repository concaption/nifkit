"use client";
import { useEffect, useMemo, useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { Check, Controls, ErrorText, FileDrop, Output, PaneHeader, Segmented, fmt, formatBytes, type ToolProps } from "./kit";
import { CodeArea, OpenFileButton, useDeferredText } from "./_data-2/ui";
import { decodeRaw, splitDelimited, textToBytes } from "./_data-3/protowire";

const PROTO = `syntax = "proto3";
package demo;

import "google/protobuf/timestamp.proto";

enum Role {
  USER = 0;
  ADMIN = 1;
}

message Person {
  string name = 1;
  int32 id = 2;
  repeated string emails = 3;
  Role role = 4;
  google.protobuf.Timestamp last_seen = 5;
  map<string, int64> scores = 6;
  bytes avatar = 7;
}`;
const HEX = "0a 03 41 64 61 10 07 1a 03 61 40 78 20 01 2a 06 08 80 e2 cf aa 06 32 0c 0a 01 61 10 81 80 80 80 80 80 80 10 3a 02 68 69";

type PB = typeof import("protobufjs");
type Parsed = { root: import("protobufjs").Root; types: string[] };

export default function ProtobufToJson({ t, c }: ToolProps) {
  const [mode, setMode] = useState<"schema" | "raw">("schema");
  const [proto, setProto] = useState(PROTO);
  const [msgText, setMsgText] = useState(HEX);
  const [file, setFile] = useState<{ name: string; bytes: Uint8Array } | null>(null);
  const [type, setType] = useState("");
  const [stream, setStream] = useState(false);
  const [enums, setEnums] = useState(true);
  const [longs, setLongs] = useState<"string" | "number">("string");
  const [bytesAs, setBytesAs] = useState<"base64" | "array">("base64");
  const [defaults, setDefaults] = useState(false);
  const [pb, setPb] = useState<PB | null>(null);
  const deferredProto = useDeferredText(proto);

  useEffect(() => {
    if (mode !== "schema" || pb) return;
    let live = true;
    import("protobufjs").then((m) => live && setPb((m.default ?? m) as PB));
    return () => {
      live = false;
    };
  }, [mode, pb]);

  const schema = useMemo((): { parsed: Parsed | null; error: string | null } => {
    if (!pb || mode !== "schema" || !deferredProto.trim()) return { parsed: null, error: null };
    try {
      const r = pb.parse(deferredProto, { keepCase: true });
      for (const imp of r.imports ?? []) {
        const common = pb.common.get(imp);
        if (common?.nested) r.root.addJSON(common.nested);
      }
      r.root.resolveAll();
      const types: string[] = [];
      const walk = (ns: import("protobufjs").NamespaceBase) => {
        for (const o of ns.nestedArray) {
          if (o instanceof pb.Type && !o.fullName.startsWith(".google.protobuf.")) types.push(o.fullName.slice(1));
          if ("nestedArray" in o) walk(o as import("protobufjs").NamespaceBase);
        }
      };
      walk(r.root);
      return { parsed: { root: r.root, types }, error: null };
    } catch (e) {
      return { parsed: null, error: `${t.badSchema}: ${e instanceof Error ? e.message : String(e)}` };
    }
  }, [pb, mode, deferredProto, t]);

  const types = schema.parsed?.types ?? [];
  const chosen = types.includes(type) ? type : (types[types.length - 1] ?? "");

  const bytes = useMemo(() => (file ? file.bytes : textToBytes(msgText)), [file, msgText]);

  const result = useMemo((): { out: string; error: string | null; count: number } => {
    if (!bytes) return { out: "", error: msgText.trim() ? t.badBytes : null, count: 0 };
    try {
      const msgs = stream ? splitDelimited(bytes) : [bytes];
      let values: unknown[];
      if (mode === "raw") values = msgs.map((m) => decodeRaw(m));
      else {
        if (!schema.parsed || !chosen) return { out: "", error: null, count: 0 };
        const T = schema.parsed.root.lookupType(chosen);
        values = msgs.map((m) => T.toObject(T.decode(m), { enums: enums ? String : undefined, longs: longs === "string" ? String : Number, bytes: bytesAs === "base64" ? String : Array, defaults, arrays: defaults, objects: defaults, oneofs: true }));
      }
      return { out: JSON.stringify(stream ? values : values[0], null, 2), error: null, count: values.length };
    } catch (e) {
      return { out: "", error: `${t.decodeFailed}: ${e instanceof Error ? e.message : String(e)}`, count: 0 };
    }
  }, [bytes, msgText, stream, mode, schema.parsed, chosen, enums, longs, bytesAs, defaults, t]);

  return (
    <div className="space-y-4">
      <Controls>
        <Segmented
          label={t.mode}
          showLabel
          value={mode}
          onChange={setMode}
          options={[
            { value: "schema", label: t.withSchema },
            { value: "raw", label: t.withoutSchema },
          ]}
        />
        {mode === "schema" && <Select label={t.messageType} size="sm" containerClassName="w-60" value={chosen} onChange={setType} options={types.map((x) => ({ value: x, label: x }))} disabled={!types.length} searchable={types.length > 8} />}
        <Check label={t.stream} v={stream} set={setStream} />
        {mode === "schema" && (
          <>
            <Check label={t.enumNames} v={enums} set={setEnums} />
            <Select
              label={t.longs}
              size="sm"
              containerClassName="w-44"
              value={longs}
              onChange={(v) => setLongs(v as typeof longs)}
              options={[
                { value: "string", label: t.longsString },
                { value: "number", label: t.longsNumber },
              ]}
            />
            <Select
              label={t.bytesAs}
              size="sm"
              containerClassName="w-44"
              value={bytesAs}
              onChange={(v) => setBytesAs(v as typeof bytesAs)}
              options={[
                { value: "base64", label: "Base64" },
                { value: "array", label: t.bytesArray },
              ]}
            />
            <Check label={t.defaults} v={defaults} set={setDefaults} />
          </>
        )}
      </Controls>
      <div className={mode === "schema" ? "grid gap-4 lg:grid-cols-2" : "grid gap-4"}>
        {mode === "schema" && (
          <div className="min-w-0">
            <PaneHeader label={t.schema}>
              <OpenFileButton label={t.openProto} accept=".proto,text/plain" onText={(s) => setProto(s)} />
              <Button type="button" size="sm" variant="ghost" disabled={!proto} onClick={() => setProto("")}>
                {c.clear}
              </Button>
            </PaneHeader>
            <CodeArea value={proto} onChange={setProto} label={t.schema} placeholder="syntax = &quot;proto3&quot;; message Example { ... }" />
            {!pb && <p className="mt-1 text-xs text-text-tertiary">{c.processing}</p>}
            <ErrorText msg={schema.error} />
          </div>
        )}
        <div className="min-w-0 space-y-3">
          <PaneHeader label={t.message}>
            {(file || msgText) && (
              <Button type="button" size="sm" variant="ghost" onClick={() => (setFile(null), setMsgText(""))}>
                {c.clear}
              </Button>
            )}
          </PaneHeader>
          {file ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface-section p-4">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-text-primary" dir="auto">
                  {file.name}
                </p>
                <p className="text-xs text-text-tertiary" dir="ltr">
                  {formatBytes(file.bytes.length)}
                </p>
              </div>
              <Badge>{t.binaryFile}</Badge>
            </div>
          ) : (
            <>
              <textarea className="code-field min-h-40" value={msgText} onChange={(e) => setMsgText(e.target.value)} spellCheck={false} dir="ltr" aria-label={t.message} placeholder={t.messagePlaceholder} />
              <FileDrop compact c={c} hint={t.dropHint} onFiles={async (f) => setFile({ name: f[0].name, bytes: new Uint8Array(await f[0].arrayBuffer()) })} />
            </>
          )}
          {bytes && <p className="text-xs text-text-tertiary">{fmt(t.byteCount, { n: bytes.length })}</p>}
        </div>
      </div>
      <ErrorText msg={result.error} />
      {result.out && (
        <>
          {stream && <p className="text-sm text-text-secondary">{fmt(t.messagesDecoded, { n: result.count })}</p>}
          <Output value={result.out} c={c} label="JSON" filename={`${file?.name.replace(/\.[^.]+$/, "") ?? "message"}.json`} rows={16} />
          {mode === "raw" && <p className="text-[13px] text-text-tertiary">{t.rawNote}</p>}
        </>
      )}
    </div>
  );
}
