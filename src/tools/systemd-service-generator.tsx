"use client";
import { useMemo, useState } from "react";
import { Check, Output, Segmented, type ToolProps } from "./kit";
import { CodeOut, GenLayout, Grid, KVRows, Pick, Presets, Section, Txt, type KV } from "./_devops/ui";

type S = {
  name: string;
  desc: string;
  type: "simple" | "exec" | "forking" | "oneshot" | "notify";
  exec: string;
  pre: string;
  reload: string;
  stop: string;
  wd: string;
  user: string;
  group: string;
  env: KV[];
  envFile: string;
  restart: "no" | "on-failure" | "always" | "on-abnormal";
  restartSec: string;
  network: boolean;
  after: string;
  scope: "system" | "user";
  harden: boolean;
  rwPaths: string;
  nofile: string;
  memMax: string;
  timer: boolean;
  calendar: string;
  persistent: boolean;
  remain: boolean;
  pidFile: string;
};

const START: S = {
  name: "myapp",
  desc: "My web application",
  type: "simple",
  exec: "/usr/bin/node /opt/myapp/server.js",
  pre: "",
  reload: "",
  stop: "",
  wd: "/opt/myapp",
  user: "myapp",
  group: "myapp",
  env: [{ k: "NODE_ENV", v: "production" }, { k: "PORT", v: "3000" }],
  envFile: "",
  restart: "on-failure",
  restartSec: "5",
  network: true,
  after: "",
  scope: "system",
  harden: true,
  rwPaths: "/var/lib/myapp",
  nofile: "",
  memMax: "",
  timer: false,
  calendar: "daily",
  persistent: true,
  remain: false,
  pidFile: "",
};

const PRESETS: Record<string, Partial<S>> = {
  node: { name: "myapp", desc: "My web application", type: "simple", exec: "/usr/bin/node /opt/myapp/server.js", wd: "/opt/myapp", env: [{ k: "NODE_ENV", v: "production" }, { k: "PORT", v: "3000" }], timer: false, restart: "on-failure" },
  python: { name: "api", desc: "Python API (gunicorn)", type: "notify", exec: "/opt/api/.venv/bin/gunicorn --bind 127.0.0.1:8000 app:app", wd: "/opt/api", user: "api", group: "api", env: [{ k: "PYTHONUNBUFFERED", v: "1" }], reload: "/bin/kill -s HUP $MAINPID", timer: false, rwPaths: "/var/lib/api" },
  go: { name: "server", desc: "Go server", type: "exec", exec: "/usr/local/bin/server --config /etc/server/config.yaml", wd: "/var/lib/server", user: "server", group: "server", env: [], timer: false, rwPaths: "/var/lib/server" },
  backup: { name: "backup", desc: "Nightly backup", type: "oneshot", exec: "/usr/local/bin/backup.sh", wd: "/", user: "root", group: "", env: [], restart: "no", timer: true, calendar: "*-*-* 02:30:00", rwPaths: "/var/backups" },
};

const quote = (v: string) => (/[\s"\\$%]/.test(v) ? `"${v.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/%/g, "%%")}"` : v);

function gen(s: S) {
  const warn: string[] = [];
  const unit = (s.name.trim() || "myapp").replace(/\.service$/, "");
  if (!/^[a-zA-Z0-9:_.@-]+$/.test(unit)) warn.push("name");
  if (!s.exec.trim()) warn.push("noExec");
  else if (!s.exec.trim().startsWith("/") && !s.exec.trim().startsWith("-/") && !s.exec.trim().startsWith("@")) warn.push("absExec");
  const user = s.scope === "system";
  const L: string[] = ["[Unit]", `Description=${s.desc.trim() || unit}`];
  if (s.network) L.push("Wants=network-online.target", `After=network-online.target${s.after.trim() ? " " + s.after.trim() : ""}`);
  else if (s.after.trim()) L.push(`After=${s.after.trim()}`);
  if (s.restart !== "no") L.push("StartLimitIntervalSec=300", "StartLimitBurst=5");
  L.push("", "[Service]", `Type=${s.type}`);
  if (s.type === "forking" && s.pidFile.trim()) L.push(`PIDFile=${s.pidFile.trim()}`);
  if (s.type === "oneshot" && s.remain) L.push("RemainAfterExit=yes");
  if (user && s.user.trim()) L.push(`User=${s.user.trim()}`);
  if (user && s.group.trim()) L.push(`Group=${s.group.trim()}`);
  if (s.wd.trim()) L.push(`WorkingDirectory=${s.wd.trim()}`);
  for (const e of s.env) if (e.k.trim()) L.push(`Environment=${quote(`${e.k.trim()}=${e.v}`)}`);
  if (s.envFile.trim()) L.push(`EnvironmentFile=${s.envFile.trim()}`);
  for (const p of s.pre.split("\n").map((x) => x.trim()).filter(Boolean)) L.push(`ExecStartPre=${p}`);
  L.push(`ExecStart=${s.exec.trim()}`);
  if (s.reload.trim()) L.push(`ExecReload=${s.reload.trim()}`);
  if (s.stop.trim()) L.push(`ExecStop=${s.stop.trim()}`);
  if (s.type !== "oneshot" && s.restart !== "no") L.push(`Restart=${s.restart}`, `RestartSec=${s.restartSec.trim() || "5"}`);
  if (s.type === "oneshot" && s.restart !== "no") warn.push("oneshotRestart");
  if (s.nofile.trim()) L.push(`LimitNOFILE=${s.nofile.trim()}`);
  if (s.memMax.trim()) L.push(`MemoryMax=${s.memMax.trim()}`);
  if (s.harden) {
    L.push("", "# Hardening (check with: systemd-analyze security " + unit + ")", "NoNewPrivileges=yes", "PrivateTmp=yes", "ProtectSystem=strict", "ProtectHome=yes", "ProtectKernelTunables=yes", "ProtectKernelModules=yes", "ProtectControlGroups=yes", "RestrictSUIDSGID=yes", "LockPersonality=yes", "RestrictRealtime=yes");
    const rw = s.rwPaths.split(/[\s,]+/).filter(Boolean);
    if (rw.length) L.push(`ReadWritePaths=${rw.join(" ")}`);
    if (s.wd.trim() && !rw.some((p) => s.wd.trim().startsWith(p))) warn.push("rw");
  }
  if (!s.timer || s.type !== "oneshot") L.push("", "[Install]", `WantedBy=${user ? "multi-user.target" : "default.target"}`);
  const service = L.join("\n") + "\n";
  const timer = s.timer
    ? `[Unit]\nDescription=Run ${unit}.service on a schedule\n\n[Timer]\nOnCalendar=${s.calendar.trim() || "daily"}\n${s.persistent ? "Persistent=true\n" : ""}RandomizedDelaySec=60\nUnit=${unit}.service\n\n[Install]\nWantedBy=timers.target\n`
    : "";
  const sc = user ? "sudo systemctl" : "systemctl --user";
  const dir = user ? "/etc/systemd/system" : "~/.config/systemd/user";
  const cmds = [`${user ? "sudo " : ""}cp ${unit}.service ${s.timer ? `${unit}.timer ` : ""}${dir}/`, `${sc} daemon-reload`, s.timer ? `${sc} enable --now ${unit}.timer` : `${sc} enable --now ${unit}.service`, s.timer ? `systemctl ${user ? "" : "--user "}list-timers ${unit}.timer` : `systemctl ${user ? "" : "--user "}status ${unit}`, `journalctl ${user ? "" : "--user "}-u ${unit} -f`];
  if (user && s.user.trim() && s.user.trim() !== "root") cmds.unshift(`sudo useradd --system --no-create-home --shell /usr/sbin/nologin ${s.user.trim()}`);
  if (s.timer && s.type !== "oneshot") warn.push("timerType");
  return { service, timer, unit, cmds: cmds.join("\n") + "\n", warn };
}

export default function SystemdServiceGenerator({ t, c }: ToolProps) {
  const [s, setS] = useState<S>(START);
  const up = (p: Partial<S>) => setS((x) => ({ ...x, ...p }));
  const out = useMemo(() => gen(s), [s]);
  return (
    <GenLayout
      form={
        <>
          <Presets label={t.presets} items={[{ id: "node", label: t.p_node }, { id: "python", label: t.p_python }, { id: "go", label: t.p_go }, { id: "backup", label: t.p_backup }]} onPick={(id) => up(PRESETS[id])} />
          <Section title={t.unit}>
            <Segmented label={t.scope} showLabel value={s.scope} onChange={(scope) => up({ scope })} options={[{ value: "system", label: t.system }, { value: "user", label: t.userUnit }]} />
            <Grid>
              <Txt label={t.name} value={s.name} set={(v) => up({ name: v })} />
              <Txt label={t.desc} value={s.desc} set={(v) => up({ desc: v })} mono={false} />
            </Grid>
            <Check label={t.network} v={s.network} set={(b) => up({ network: b })} />
            <Txt label={t.after} value={s.after} set={(v) => up({ after: v })} placeholder="postgresql.service redis.service" />
          </Section>
          <Section title={t.service}>
            <Grid>
              <Pick label={t.type} value={s.type} set={(v) => up({ type: v })} options={(["simple", "exec", "notify", "forking", "oneshot"] as const).map((v) => ({ value: v, label: `${v} - ${t[`ty_${v}`]}` }))} />
              {s.type === "forking" && <Txt label={t.pidFile} value={s.pidFile} set={(v) => up({ pidFile: v })} placeholder="/run/myapp.pid" />}
              <Txt label={t.exec} value={s.exec} set={(v) => up({ exec: v })} className="sm:col-span-2" hint={t.execHint} />
              <Txt label={t.reload} value={s.reload} set={(v) => up({ reload: v })} placeholder="/bin/kill -HUP $MAINPID" />
              <Txt label={t.stop} value={s.stop} set={(v) => up({ stop: v })} />
              <Txt label={t.wd} value={s.wd} set={(v) => up({ wd: v })} />
              {s.scope === "system" && <Txt label={t.user} value={s.user} set={(v) => up({ user: v })} />}
              {s.scope === "system" && <Txt label={t.group} value={s.group} set={(v) => up({ group: v })} />}
            </Grid>
            <label className="label" htmlFor="sd-pre">
              {t.pre}
            </label>
            <textarea id="sd-pre" className="code-field min-h-12" rows={2} dir="ltr" value={s.pre} onChange={(e) => up({ pre: e.target.value })} spellCheck={false} />
            {s.type === "oneshot" && <Check label={t.remain} v={s.remain} set={(b) => up({ remain: b })} />}
          </Section>
          <Section title={t.env}>
            <KVRows items={s.env} set={(env) => up({ env })} c={c} addLabel={t.addEnv} keyLabel={t.key} valueLabel={t.value} />
            <Txt label={t.envFile} value={s.envFile} set={(v) => up({ envFile: v })} placeholder="/etc/myapp/env" hint={t.envFileHint} />
          </Section>
          <Section title={t.reliability}>
            <Grid>
              <Pick label={t.restart} value={s.restart} set={(v) => up({ restart: v })} options={(["on-failure", "always", "on-abnormal", "no"] as const).map((v) => ({ value: v, label: v }))} />
              <Txt label={t.restartSec} value={s.restartSec} set={(v) => up({ restartSec: v.replace(/[^\dmsh ]/g, "") })} />
              <Txt label={t.nofile} value={s.nofile} set={(v) => up({ nofile: v })} placeholder="65536" />
              <Txt label={t.memMax} value={s.memMax} set={(v) => up({ memMax: v })} placeholder="512M" />
            </Grid>
            <Check label={t.harden} v={s.harden} set={(b) => up({ harden: b })} />
            {s.harden && <Txt label={t.rwPaths} value={s.rwPaths} set={(v) => up({ rwPaths: v })} hint={t.rwHint} />}
          </Section>
          <Section title={t.timerTitle}>
            <Check label={t.timer} v={s.timer} set={(b) => up({ timer: b, type: b ? "oneshot" : s.type === "oneshot" ? "simple" : s.type })} />
            {s.timer && (
              <>
                <Txt label={t.calendar} value={s.calendar} set={(v) => up({ calendar: v })} hint={t.calendarHint} />
                <Check label={t.persistent} v={s.persistent} set={(b) => up({ persistent: b })} />
              </>
            )}
          </Section>
        </>
      }
      code={
        <>
          <CodeOut value={out.service} c={c} label={`${out.unit}.service`} filename={`${out.unit}.service`} rows={22} warnings={out.warn.map((w) => t[`w_${w}`])} />
          {out.timer && <Output value={out.timer} c={c} label={`${out.unit}.timer`} filename={`${out.unit}.timer`} rows={10} />}
          <Output value={out.cmds} c={c} label={t.install} rows={6} />
        </>
      }
    />
  );
}
