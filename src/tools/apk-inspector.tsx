"use client";
import { useMemo, useState } from "react";
import type JSZip from "jszip";
import { Badge } from "@/components/ui/Badge";
import { SearchInput } from "@/components/ui/SearchInput";
import { Tabs } from "@/components/ui/Tabs";
import { DownloadButton, ErrorText, FileDrop, Panel, Stat, Stats, baseName, fmt, formatBytes, type ToolProps } from "./kit";
import { all, attr, decodeAxml, toXml, type XNode } from "./_files-2/axml";
import { FileLine, KV, TableBox, td, th } from "./_files-2/ui";

const DANGEROUS = new Set(
  "CAMERA RECORD_AUDIO ACCESS_FINE_LOCATION ACCESS_COARSE_LOCATION ACCESS_BACKGROUND_LOCATION READ_CONTACTS WRITE_CONTACTS GET_ACCOUNTS READ_CALENDAR WRITE_CALENDAR READ_PHONE_STATE READ_PHONE_NUMBERS CALL_PHONE READ_CALL_LOG WRITE_CALL_LOG ADD_VOICEMAIL USE_SIP PROCESS_OUTGOING_CALLS ANSWER_PHONE_CALLS BODY_SENSORS BODY_SENSORS_BACKGROUND SEND_SMS RECEIVE_SMS READ_SMS RECEIVE_WAP_PUSH RECEIVE_MMS READ_EXTERNAL_STORAGE WRITE_EXTERNAL_STORAGE READ_MEDIA_IMAGES READ_MEDIA_VIDEO READ_MEDIA_AUDIO READ_MEDIA_VISUAL_USER_SELECTED ACTIVITY_RECOGNITION ACCESS_MEDIA_LOCATION BLUETOOTH_SCAN BLUETOOTH_CONNECT BLUETOOTH_ADVERTISE NEARBY_WIFI_DEVICES UWB_RANGING POST_NOTIFICATIONS".split(" "),
);
const SPECIAL = new Set("SYSTEM_ALERT_WINDOW REQUEST_INSTALL_PACKAGES MANAGE_EXTERNAL_STORAGE BIND_ACCESSIBILITY_SERVICE QUERY_ALL_PACKAGES SCHEDULE_EXACT_ALARM PACKAGE_USAGE_STATS WRITE_SETTINGS BIND_DEVICE_ADMIN BIND_NOTIFICATION_LISTENER_SERVICE REQUEST_IGNORE_BATTERY_OPTIMIZATIONS USE_FULL_SCREEN_INTENT".split(" "));
const ANDROID: Record<number, string> = { 16: "4.1", 17: "4.2", 18: "4.3", 19: "4.4", 21: "5.0", 22: "5.1", 23: "6", 24: "7.0", 25: "7.1", 26: "8.0", 27: "8.1", 28: "9", 29: "10", 30: "11", 31: "12", 32: "12L", 33: "13", 34: "14", 35: "15", 36: "16", 37: "17" };
const sdk = (v?: string) => (v ? `API ${v}${ANDROID[Number(v)] ? ` (Android ${ANDROID[Number(v)]})` : ""}` : "-");

type Comp = { kind: string; name: string; exported: string; actions: string[]; launcher: boolean };
type Info = { root: XNode; xml: string; files: { path: string; size: number; csize: number }[]; sign: string[] };

/** Find the APK Signing Block (v2/v3) right before the ZIP central directory. */
async function signingSchemes(f: File): Promise<string[]> {
  const tail = new Uint8Array(await f.slice(Math.max(0, f.size - 65557)).arrayBuffer());
  const dv = new DataView(tail.buffer);
  let eocd = -1;
  for (let i = tail.length - 22; i >= 0; i--)
    if (dv.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  if (eocd < 0) return [];
  const cd = dv.getUint32(eocd + 16, true);
  if (cd < 32) return [];
  const head = new Uint8Array(await f.slice(cd - 24, cd).arrayBuffer());
  if (new TextDecoder().decode(head.subarray(8)) !== "APK Sig Block 42") return [];
  const size = Number(new DataView(head.buffer).getBigUint64(0, true));
  const block = new Uint8Array(await f.slice(cd - size - 8, cd).arrayBuffer());
  const bv = new DataView(block.buffer);
  const out: string[] = [];
  const names: Record<number, string> = { 0x7109871a: "v2", 0xf05368c0: "v3", 0x1b93ad61: "v3.1", 0x42726577: "verity padding", 0x6dff800d: "source stamp" };
  for (let p = 8; p + 12 <= block.length - 24; ) {
    const len = Number(bv.getBigUint64(p, true));
    const id = bv.getUint32(p + 8, true);
    if (names[id] && !names[id].includes("padding")) out.push(names[id]);
    if (len < 4) break;
    p += 8 + len;
  }
  return out;
}

export default function ApkInspector({ t, c }: ToolProps) {
  const [file, setFile] = useState<File | null>(null);
  const [info, setInfo] = useState<Info | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState("overview");
  const [q, setQ] = useState("");

  async function open(f: File) {
    setFile(f);
    setInfo(null);
    setErr(null);
    setBusy(true);
    try {
      const JSZip = (await import("jszip")).default;
      const zip = await JSZip.loadAsync(f);
      const man = zip.file("AndroidManifest.xml");
      if (!man) throw new Error(t.noManifest);
      const root = decodeAxml(await man.async("uint8array"));
      const files: Info["files"] = [];
      zip.forEach((path, o: JSZip.JSZipObject) => {
        const d = (o as unknown as { _data?: { uncompressedSize?: number; compressedSize?: number } })._data;
        if (!o.dir) files.push({ path, size: d?.uncompressedSize ?? 0, csize: d?.compressedSize ?? 0 });
      });
      const sign: string[] = await signingSchemes(f).catch(() => []);
      if (files.some((x) => /^META-INF\/[^/]+\.(RSA|DSA|EC)$/i.test(x.path))) sign.unshift("v1 (JAR)");
      setInfo({ root, xml: toXml(root), files, sign });
    } catch (e) {
      const m = e instanceof Error ? e.message : String(e);
      setErr(m === "not-axml" ? t.notBinary : fmt(t.readError, { msg: m }));
    } finally {
      setBusy(false);
    }
  }

  const d = useMemo(() => {
    if (!info) return null;
    const r = info.root;
    const usesSdk = all(r, "uses-sdk")[0];
    const app = all(r, "application")[0];
    const perms = all(r, "uses-permission").concat(all(r, "uses-permission-sdk-23")).map((n) => ({ name: attr(n, "name") ?? "", max: attr(n, "maxSdkVersion") }));
    const features = all(r, "uses-feature").map((n) => ({ name: attr(n, "name") ?? (attr(n, "glEsVersion") ? `OpenGL ES ${attr(n, "glEsVersion")}` : "?"), required: attr(n, "required") !== "false" }));
    const comps: Comp[] = [];
    for (const kind of ["activity", "activity-alias", "service", "receiver", "provider"])
      for (const n of all(r, kind)) {
        const actions = all(n, "action").map((a) => attr(a, "name") ?? "");
        const cats = all(n, "category").map((a) => attr(a, "name") ?? "");
        comps.push({ kind, name: attr(n, "name") ?? "?", exported: attr(n, "exported") ?? (actions.length ? t.implicit : "false"), actions, launcher: actions.includes("android.intent.action.MAIN") && cats.includes("android.intent.category.LAUNCHER") });
      }
    const dex = info.files.filter((f) => /^classes\d*\.dex$/.test(f.path));
    const abis = [...new Set(info.files.filter((f) => f.path.startsWith("lib/")).map((f) => f.path.split("/")[1]))];
    const group = (pred: (p: string) => boolean) => info.files.filter((f) => pred(f.path)).reduce((a, f) => a + f.size, 0);
    const sizes = [
      [t.code, group((p) => /\.dex$/.test(p))],
      [t.nativeLibs, group((p) => p.startsWith("lib/"))],
      [t.resources, group((p) => p.startsWith("res/") || p === "resources.arsc")],
      [t.assets, group((p) => p.startsWith("assets/"))],
      [t.other, group((p) => !/\.dex$/.test(p) && !p.startsWith("lib/") && !p.startsWith("res/") && p !== "resources.arsc" && !p.startsWith("assets/"))],
    ] as [string, number][];
    return {
      pkg: attr(r, "package") ?? "-",
      versionName: attr(r, "versionName") ?? "-",
      versionCode: attr(r, "versionCode") ?? "-",
      minSdk: attr(usesSdk ?? r, "minSdkVersion"),
      targetSdk: attr(usesSdk ?? r, "targetSdkVersion"),
      compileSdk: attr(r, "compileSdkVersion") ?? attr(r, "platformBuildVersionCode"),
      appName: app ? attr(app, "name") : undefined,
      debuggable: app ? attr(app, "debuggable") === "true" : false,
      backup: app ? attr(app, "allowBackup") : undefined,
      cleartext: app ? attr(app, "usesCleartextTraffic") : undefined,
      perms,
      features,
      comps,
      dex,
      abis,
      sizes,
    };
  }, [info, t]);

  const files = useMemo(() => {
    if (!info) return [];
    const n = q.trim().toLowerCase();
    return info.files.filter((f) => !n || f.path.toLowerCase().includes(n)).sort((a, b) => b.size - a.size);
  }, [info, q]);
  const total = info?.files.reduce((a, f) => a + f.size, 0) ?? 0;
  const permLevel = (p: string) => {
    const s = p.replace(/^android\.permission\./, "");
    return p.startsWith("android.permission.") && DANGEROUS.has(s) ? "danger" : p.startsWith("android.permission.") && SPECIAL.has(s) ? "special" : "normal";
  };

  return (
    <div className="space-y-4">
      <FileDrop c={c} accept=".apk,application/vnd.android.package-archive" compact={!!file} onFiles={(f) => open(f[0])} hint={t.dropHint} />
      {file && <FileLine name={file.name} size={formatBytes(file.size)} />}
      {busy && <p className="text-sm text-text-secondary">{c.processing}</p>}
      <ErrorText msg={err} />
      {info && d && (
        <>
          <Stats>
            <Stat label={t.version} value={d.versionName} hint={`${t.versionCode} ${d.versionCode}`} />
            <Stat label={t.minSdk} value={d.minSdk ?? "-"} hint={d.minSdk && ANDROID[Number(d.minSdk)] ? `Android ${ANDROID[Number(d.minSdk)]}` : undefined} />
            <Stat label={t.permissions} value={d.perms.length} hint={fmt(t.dangerousN, { n: d.perms.filter((p) => permLevel(p.name) === "danger").length })} />
            <Stat label={t.dexFiles} value={d.dex.length} hint={formatBytes(d.dex.reduce((a, x) => a + x.size, 0))} />
          </Stats>
          <Tabs
            activeTab={tab}
            onChange={setTab}
            tabs={[
              { id: "overview", label: t.overview },
              { id: "perms", label: t.permissions, count: d.perms.length },
              { id: "comps", label: t.components, count: d.comps.length },
              { id: "manifest", label: "AndroidManifest.xml" },
              { id: "files", label: t.files, count: info.files.length },
            ]}
          />
          {tab === "overview" && (
            <div className="space-y-4">
              <KV
                rows={[
                  [t.package, <code key="p" dir="ltr" className="font-mono text-[13px]">{d.pkg}</code>],
                  [t.version, `${d.versionName} (${d.versionCode})`],
                  [t.minSdk, sdk(d.minSdk)],
                  [t.targetSdk, sdk(d.targetSdk)],
                  [t.compileSdk, sdk(d.compileSdk)],
                  [t.appClass, d.appName ? <code key="a" dir="ltr" className="break-all font-mono text-[13px]">{d.appName}</code> : "-"],
                  [t.launcher, d.comps.filter((x) => x.launcher).map((x) => x.name).join(", ") || "-"],
                  [t.abis, d.abis.join(", ") || t.noNative],
                  [t.signing, info.sign.join(", ") || t.unsigned],
                  [t.flags, [d.debuggable && t.debuggable, d.backup === "true" && t.allowBackup, d.cleartext === "true" && t.cleartext].filter(Boolean).join(", ") || "-"],
                  [t.features, d.features.map((f) => f.name + (f.required ? "" : ` (${t.optional})`)).join(", ") || "-"],
                ]}
              />
              <Panel className="space-y-2">
                <p className="text-sm font-semibold text-text-primary">{t.sizeBreakdown}</p>
                {d.sizes.map(([k, v]) => (
                  <div key={k} className="flex items-center gap-3 text-sm">
                    <span className="w-28 shrink-0">{k}</span>
                    <div className="h-2 flex-1 overflow-hidden rounded-full bg-surface-section">
                      <div className="h-full rounded-full bg-brand-primary" style={{ width: `${(v / Math.max(1, total)) * 100}%` }} />
                    </div>
                    <span className="w-20 text-end tabular-nums text-text-secondary" dir="ltr">{formatBytes(v)}</span>
                  </div>
                ))}
                <p className="text-xs text-text-tertiary">{t.labelNote}</p>
              </Panel>
            </div>
          )}
          {tab === "perms" && (
            <TableBox>
              <thead>
                <tr>
                  <th className={th}>{t.permission}</th>
                  <th className={th}>{t.level}</th>
                </tr>
              </thead>
              <tbody>
                {d.perms.map((p) => {
                  const lv = permLevel(p.name);
                  return (
                    <tr key={p.name}>
                      <td className={`${td} break-all font-mono text-[13px]`} dir="ltr">{p.name}{p.max ? ` (max SDK ${p.max})` : ""}</td>
                      <td className={td}>
                        <Badge variant={lv === "danger" ? "error" : lv === "special" ? "warning" : "default"}>{lv === "danger" ? t.dangerous : lv === "special" ? t.special : t.normal}</Badge>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </TableBox>
          )}
          {tab === "comps" && (
            <TableBox>
              <thead>
                <tr>
                  <th className={th}>{t.type}</th>
                  <th className={th}>{t.name}</th>
                  <th className={th}>{t.exported}</th>
                  <th className={th}>{t.intents}</th>
                </tr>
              </thead>
              <tbody>
                {d.comps.map((x, i) => (
                  <tr key={i}>
                    <td className={`${td} whitespace-nowrap`}>{x.kind}{x.launcher && <Badge variant="brand" className="ms-2">{t.launcherBadge}</Badge>}</td>
                    <td className={`${td} break-all font-mono text-[13px]`} dir="ltr">{x.name}</td>
                    <td className={td}>{x.exported}</td>
                    <td className={`${td} break-all font-mono text-xs text-text-tertiary`} dir="ltr">{x.actions.join(", ")}</td>
                  </tr>
                ))}
              </tbody>
            </TableBox>
          )}
          {tab === "manifest" && (
            <div className="space-y-2">
              <pre className="max-h-[640px] overflow-auto rounded-xl border border-border bg-surface-section p-3 font-mono text-[12.5px] leading-5 text-text-primary" dir="ltr">{info.xml}</pre>
              <DownloadButton data={info.xml} filename={`${baseName(file!.name)}-AndroidManifest.xml`} type="application/xml" c={c} />
            </div>
          )}
          {tab === "files" && (
            <div className="space-y-3">
              <SearchInput value={q} onChange={setQ} placeholder={t.search} ariaLabel={t.search} />
              <TableBox>
                <thead>
                  <tr>
                    <th className={th}>{t.path}</th>
                    <th className={`${th} text-end`}>{t.size}</th>
                    <th className={`${th} text-end`}>{t.compressed}</th>
                  </tr>
                </thead>
                <tbody>
                  {files.slice(0, 3000).map((f) => (
                    <tr key={f.path}>
                      <td className={`${td} break-all font-mono text-[13px]`} dir="ltr">{f.path}</td>
                      <td className={`${td} whitespace-nowrap text-end tabular-nums`} dir="ltr">{formatBytes(f.size)}</td>
                      <td className={`${td} whitespace-nowrap text-end tabular-nums text-text-secondary`} dir="ltr">{formatBytes(f.csize)}</td>
                    </tr>
                  ))}
                </tbody>
              </TableBox>
            </div>
          )}
        </>
      )}
    </div>
  );
}
