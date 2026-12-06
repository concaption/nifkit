"use client";
import { useMemo, useRef, useState } from "react";
import { Upload } from "@/components/icons";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { Check, Controls, CopyButton, DownloadButton, ErrorText, PaneHeader, formatBytes, type ToolProps, useRecordFiles } from "./kit";
import { indentOptions, jsonIndent, sortKeysDeep } from "./_data-2/convert";
import { ClearOrExample, CodeArea, useDeferredText } from "./_data-2/ui";
import { isBinaryPlist, parseBinaryPlist, parseXmlPlist, writeBinaryPlist, type DataMode } from "./_data-3/plist";

const SAMPLE = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleIdentifier</key>
  <string>com.nifkit.app</string>
  <key>CFBundleShortVersionString</key>
  <string>2.1.0</string>
  <key>LSMinimumSystemVersion</key>
  <string>13.0</string>
  <key>NSHighResolutionCapable</key>
  <true/>
  <key>BuildNumber</key>
  <integer>418</integer>
  <key>Released</key>
  <date>2026-12-05T09:00:00Z</date>
  <key>CFBundleURLTypes</key>
  <array>
    <dict>
      <key>CFBundleURLSchemes</key>
      <array><string>nifkit</string></array>
    </dict>
  </array>
  <key>Icon</key>
  <data>iVBORw0KGgo=</data>
</dict>
</plist>`;

export default function PlistToJson({ t, c }: ToolProps) {
  const [text, setText] = useState(SAMPLE);
  const [bin, setBin] = useState<{ name: string; bytes: Uint8Array } | null>(null);
  const [name, setName] = useState<string | null>(null);
  const [indent, setIndent] = useState("2");
  const [data, setData] = useState<DataMode>("base64");
  const [sort, setSort] = useState(false);
  const deferred = useDeferredText(text);
  const fileRef = useRef<HTMLInputElement>(null);
  const record = useRecordFiles({ accept: ".plist,.xml,.strings,.mobileprovision,.bplist,application/x-plist,text/xml,application/xml", restore: (fs) => void open(fs[0]) });

  const { out, error } = useMemo(() => {
    try {
      let v: unknown;
      if (bin) v = parseBinaryPlist(bin.bytes, { data });
      else if (!deferred.trim()) return { out: "", error: null };
      else v = parseXmlPlist(deferred, { data });
      if (sort) v = sortKeysDeep(v);
      return { out: JSON.stringify(v, null, jsonIndent(indent)), error: null };
    } catch (e) {
      return { out: "", error: `${t.invalid}: ${e instanceof Error ? e.message : String(e)}` };
    }
  }, [bin, deferred, data, sort, indent, t]);

  async function open(f: File) {
    const bytes = new Uint8Array(await f.arrayBuffer());
    setName(f.name.replace(/\.[^.]+$/, ""));
    if (isBinaryPlist(bytes)) setBin({ name: f.name, bytes });
    else {
      setBin(null);
      setText(new TextDecoder().decode(bytes));
    }
  }
  function sampleBinary() {
    const bytes = writeBinaryPlist({ CFBundleIdentifier: "com.nifkit.app", CFBundleShortVersionString: "2.1.0", NSHighResolutionCapable: true, BuildNumber: 418, Languages: ["en", "ar", "ja"] });
    setBin({ name: "Info.plist", bytes });
    setName("Info");
  }

  return (
    <div className="space-y-4">
      <Controls>
        <Select label={t.indent} size="sm" containerClassName="w-36" value={indent} onChange={setIndent} options={indentOptions(t)} />
        <Select
          label={t.dataAs}
          size="sm"
          containerClassName="w-44"
          value={data}
          onChange={(v) => setData(v as DataMode)}
          options={[
            { value: "base64", label: "Base64" },
            { value: "hex", label: "Hex" },
          ]}
        />
        <Check label={t.sortKeys} v={sort} set={setSort} />
      </Controls>
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="min-w-0">
          <PaneHeader label={t.plist}>
            <Button type="button" size="sm" variant="ghost" className="gap-1.5" onClick={() => fileRef.current?.click()}>
              <Upload size={15} aria-hidden="true" />
              {t.openFile}
            </Button>
            <input
              ref={fileRef}
              type="file"
              hidden
              accept=".plist,.xml,.strings,.mobileprovision,.bplist,application/x-plist,text/xml,application/xml"
              onChange={(e) => {
                const f = record(e.target.files)[0];
                e.target.value = "";
                if (f) open(f);
              }}
            />
            {bin ? (
              <Button type="button" size="sm" variant="ghost" onClick={() => (setBin(null), setName(null))}>
                {c.clear}
              </Button>
            ) : (
              <ClearOrExample empty={!text} sample={SAMPLE} t={t} c={c} onClear={() => (setText(""), setName(null))} onSample={() => setText(SAMPLE)} />
            )}
          </PaneHeader>
          {bin ? (
            <div className="subpanel flex min-h-56 flex-col items-center justify-center gap-2 p-6 text-center lg:min-h-80">
              <Badge>{t.binary}</Badge>
              <p className="text-sm font-medium text-text-primary [overflow-wrap:anywhere]" dir="auto">
                {bin.name}
              </p>
              <p className="text-xs text-text-tertiary" dir="ltr">
                {formatBytes(bin.bytes.length)}
              </p>
            </div>
          ) : (
            <div
              onDrop={(e) => {
                const f = e.dataTransfer.files?.[0];
                if (!f) return;
                e.preventDefault();
                open(f);
              }}
              onDragOver={(e) => e.preventDefault()}
            >
              <CodeArea value={text} onChange={setText} label={t.plist} placeholder={t.placeholder} />
            </div>
          )}
          {!bin && (
            <Button type="button" size="sm" variant="ghost" className="mt-2" onClick={sampleBinary}>
              {t.tryBinary}
            </Button>
          )}
        </div>
        <div className="min-w-0">
          <PaneHeader label="JSON">
            <DownloadButton data={out} filename={`${name ?? "plist"}.json`} c={c} />
            <CopyButton text={out} c={c} variant="primary" />
          </PaneHeader>
          <CodeArea value={out} readOnly label="JSON" />
          <ErrorText msg={error} />
        </div>
      </div>
    </div>
  );
}
