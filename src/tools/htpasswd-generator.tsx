"use client";
import { useEffect, useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Plus, Shuffle, Trash2 } from "@/components/icons";
import { Check, Controls, CopyButton, DownloadButton, ErrorText, Output, PaneHeader, fmt, type ToolProps } from "./kit";
import { detect, hashPassword, validUser, verify, type Format } from "./_hashes-crypto/htpasswd";

type Entry = { user: string; hash: string };

function randomPassword(len = 16) {
  const set = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789-_.!@#%";
  const r = crypto.getRandomValues(new Uint32Array(len));
  return Array.from(r, (x) => set[x % set.length]).join("");
}

export default function HtpasswdGenerator({ t, c }: ToolProps) {
  const [user, setUser] = useState("admin");
  const [pass, setPass] = useState("");
  const [show, setShow] = useState(true);
  const [format, setFormat] = useState<Format>("bcrypt");
  const [cost, setCost] = useState<number | null>(10);
  const [line, setLine] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [entries, setEntries] = useState<Entry[]>([]);

  const [vLine, setVLine] = useState("");
  const [vPass, setVPass] = useState("");
  const [vRes, setVRes] = useState<boolean | null | "idle">("idle");

  useEffect(() => setPass((p) => p || randomPassword()), []);

  const generate = async () => {
    setErr(null);
    if (!validUser(user)) return setErr(t.badUser);
    if (!pass) return setErr(t.noPass);
    if (format === "bcrypt" && (cost == null || cost < 4 || cost > 17)) return setErr(t.badCost);
    setBusy(true);
    try {
      const hash = await hashPassword(pass, format, cost ?? 10);
      setLine(`${user}:${hash}`);
      setEntries((list) => [...list.filter((e) => e.user !== user), { user, hash }]);
    } catch {
      setErr(c.error);
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    setVRes("idle");
    const raw = vLine.trim();
    if (!raw || !vPass) return;
    const hash = raw.includes(":") && !/^\{/.test(raw) ? raw.slice(raw.indexOf(":") + 1) : raw;
    let live = true;
    const h = setTimeout(async () => {
      const r = await verify(vPass, hash.trim()).catch(() => null);
      if (live) setVRes(r);
    }, 200);
    return () => {
      live = false;
      clearTimeout(h);
    };
  }, [vLine, vPass]);

  const vHash = vLine.trim().includes(":") && !/^\{/.test(vLine.trim()) ? vLine.trim().slice(vLine.trim().indexOf(":") + 1) : vLine.trim();
  const kind = vHash ? detect(vHash) : null;
  const file = entries.map((e) => `${e.user}:${e.hash}`).join("\n") + (entries.length ? "\n" : "");

  return (
    <div className="space-y-4">
      <Controls>
        <div className="min-w-0 flex-1 basis-44">
          <Input label={t.username} value={user} onChange={(e) => setUser(e.target.value)} dir="ltr" autoComplete="off" spellCheck={false} />
        </div>
        <div className="min-w-0 flex-1 basis-56">
          <Input label={t.password} type={show ? "text" : "password"} value={pass} onChange={(e) => setPass(e.target.value)} dir="ltr" autoComplete="new-password" spellCheck={false} className="font-mono" />
        </div>
        <IconButton label={t.randomPassword} onClick={() => setPass(randomPassword())} variant="secondary">
          <Shuffle size={16} />
        </IconButton>
        <Check label={t.show} v={show} set={setShow} />
      </Controls>

      <Controls>
        <Select
          label={t.format}
          containerClassName="w-full sm:w-72"
          value={format}
          onChange={(v) => setFormat(v as Format)}
          options={[
            { value: "bcrypt", label: t.fmtBcrypt, description: t.fmtBcryptDesc },
            { value: "apr1", label: t.fmtApr1, description: t.fmtApr1Desc },
            { value: "sha1", label: t.fmtSha1, description: t.fmtSha1Desc },
          ]}
        />
        {format === "bcrypt" && <NumberField label={t.cost} value={cost} onChange={setCost} min={4} max={17} step={1} hint={t.costHint} className="w-44" />}
        <Button variant="primary" onClick={generate} isLoading={busy} className="gap-1.5">
          <Plus size={16} aria-hidden="true" />
          {t.generate}
        </Button>
      </Controls>

      <ErrorText msg={err} />

      {line && (
        <div className="flex min-w-0 items-center gap-3 rounded-xl border border-border bg-surface-card p-4 shadow-xs">
          <div className="min-w-0 flex-1">
            <div className="text-xs text-text-secondary">{t.line}</div>
            <output className="block break-all font-mono text-[14px] text-text-primary" dir="ltr" aria-live="polite">
              {line}
            </output>
          </div>
          <CopyButton text={line} c={c} />
        </div>
      )}

      {entries.length > 0 && (
        <div className="min-w-0">
          <PaneHeader label={fmt(t.fileTitle, { n: entries.length })}>
            <DownloadButton data={file} filename=".htpasswd" c={c} />
            <CopyButton text={file} c={c} />
          </PaneHeader>
          <ul className="divide-y divide-border rounded-xl border border-border bg-surface-section">
            {entries.map((e) => (
              <li key={e.user} className="flex items-center gap-2 px-3 py-2">
                <span className="min-w-0 flex-1 break-all font-mono text-[13px] text-text-primary" dir="ltr">
                  {e.user}:{e.hash}
                </span>
                <IconButton label={fmt(t.removeUser, { u: e.user })} size="sm" variant="ghost" onClick={() => setEntries((l) => l.filter((x) => x.user !== e.user))}>
                  <Trash2 size={14} />
                </IconButton>
              </li>
            ))}
          </ul>
          <p className="mt-1 text-xs text-text-tertiary">{t.fileHint}</p>
        </div>
      )}

      <Output value={`AuthType Basic\nAuthName "${t.realm}"\nAuthUserFile /etc/apache2/.htpasswd\nRequire valid-user`} c={c} label={t.htaccess} rows={4} />

      <div className="panel space-y-3">
        <h2 className="text-sm font-semibold text-text-primary">{t.verifyTitle}</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <Input label={t.verifyLine} value={vLine} onChange={(e) => setVLine(e.target.value)} placeholder="admin:$apr1$..." dir="ltr" className="font-mono" spellCheck={false} />
          <Input label={t.password} value={vPass} onChange={(e) => setVPass(e.target.value)} dir="ltr" autoComplete="off" spellCheck={false} />
        </div>
        {kind && (
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <Badge>{t["kind_" + kind] ?? kind}</Badge>
            {vRes === true && <span className="text-semantic-success">{t.verifyOk}</span>}
            {vRes === false && <span className="text-semantic-error">{t.verifyNo}</span>}
            {vRes === null && vPass && <span className="text-semantic-warning">{t.verifyUnsupported}</span>}
          </div>
        )}
      </div>

      <p className="text-xs text-text-tertiary">{t.note}</p>
    </div>
  );
}
