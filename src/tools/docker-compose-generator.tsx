"use client";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Select } from "@/components/ui/Select";
import { Plus, Trash2 } from "@/components/icons";
import { Check, Controls, Panel, fmt, type ToolProps } from "./kit";
import { CodeTabs } from "./_design/w2";
import { Presets } from "./_design/a-ui";
import { composeYaml, type Service } from "./_web-dev-3/data";

// Form state keeps list fields as one-per-line text so typing never fights the parser.
type Form = { name: string; image: string; build: string; containerName: string; command: string; ports: string; env: string; envFile: string; volumes: string; dependsOn: string; restart: string; networks: string; healthcheck: string };

const blank = (name: string): Form => ({ name, image: "", build: "", containerName: "", command: "", ports: "", env: "", envFile: "", volumes: "", dependsOn: "", restart: "unless-stopped", networks: "", healthcheck: "" });
const svc = (p: Partial<Form> & { name: string }): Form => ({ ...blank(p.name), ...p });

const TEMPLATES: Record<string, Form[]> = {
  webDb: [
    svc({ name: "web", image: "nginx:1.27-alpine", ports: "8080:80", volumes: "./site:/usr/share/nginx/html:ro", dependsOn: "app" }),
    svc({ name: "app", build: ".", ports: "3000:3000", env: "NODE_ENV=production\nDATABASE_URL=postgres://app:secret@db:5432/app", dependsOn: "db" }),
    svc({ name: "db", image: "postgres:16-alpine", env: "POSTGRES_USER=app\nPOSTGRES_PASSWORD=secret\nPOSTGRES_DB=app", volumes: "pgdata:/var/lib/postgresql/data", healthcheck: "pg_isready -U app" }),
  ],
  wordpress: [
    svc({ name: "wordpress", image: "wordpress:6.6-apache", ports: "8000:80", env: "WORDPRESS_DB_HOST=db\nWORDPRESS_DB_USER=wp\nWORDPRESS_DB_PASSWORD=secret\nWORDPRESS_DB_NAME=wp", volumes: "wp_data:/var/www/html", dependsOn: "db" }),
    svc({ name: "db", image: "mysql:8.4", env: "MYSQL_DATABASE=wp\nMYSQL_USER=wp\nMYSQL_PASSWORD=secret\nMYSQL_ROOT_PASSWORD=change-me", volumes: "db_data:/var/lib/mysql" }),
  ],
  nodeRedis: [
    svc({ name: "api", build: "./api", ports: "4000:4000", env: "REDIS_URL=redis://cache:6379", dependsOn: "cache", command: "npm start" }),
    svc({ name: "cache", image: "redis:7-alpine", volumes: "redis_data:/data", command: "redis-server --appendonly yes" }),
  ],
  blank: [blank("app")],
};

const lines = (s: string) => s.split(/\r?\n|,(?=\s*\S)/).map((x) => x.trim()).filter(Boolean);
const toService = (f: Form): Service => ({
  ...f,
  ports: lines(f.ports),
  volumes: f.volumes.split(/\r?\n/).map((x) => x.trim()).filter(Boolean),
  dependsOn: lines(f.dependsOn),
  networks: lines(f.networks),
  env: f.env
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith("#"))
    .map((l) => {
      const i = l.indexOf("=");
      return i < 0 ? { k: l, v: "" } : { k: l.slice(0, i).trim(), v: l.slice(i + 1).trim() };
    }),
});

function Text({ id, label, v, set, ph, area, hint }: { id: string; label: string; v: string; set: (s: string) => void; ph?: string; area?: boolean; hint?: string }) {
  return (
    <div className="min-w-0">
      <label className="label" htmlFor={id}>
        {label}
      </label>
      {area ? (
        <textarea id={id} className="code-field min-h-20" rows={3} dir="ltr" value={v} onChange={(e) => set(e.target.value)} placeholder={ph} spellCheck={false} />
      ) : (
        <input id={id} className="field font-mono" dir="ltr" value={v} onChange={(e) => set(e.target.value)} placeholder={ph} spellCheck={false} autoComplete="off" />
      )}
      {hint && <p className="mt-1 text-xs text-text-tertiary">{hint}</p>}
    </div>
  );
}

export default function DockerComposeGenerator({ t, c }: ToolProps) {
  const [forms, setForms] = useState<Form[]>(TEMPLATES.webDb);
  const [projectName, setProjectName] = useState("");
  const [version, setVersion] = useState(false);
  const upd = (i: number, p: Partial<Form>) => setForms((fs) => fs.map((f, j) => (j === i ? { ...f, ...p } : f)));
  const r = useMemo(() => composeYaml(forms.map(toService), { version, name: projectName }), [forms, version, projectName]);
  const restartOpts = ["no", "always", "unless-stopped", "on-failure"].map((v) => ({ value: v, label: v }));
  return (
    <div className="space-y-4">
      <Controls>
        <Presets label={t.templates} items={Object.keys(TEMPLATES).map((k) => ({ name: t[k] ?? k, v: k }))} onPick={(k) => setForms(TEMPLATES[k].map((f) => ({ ...f })))} />
        <div className="w-48">
          <label className="label" htmlFor="dc-name">
            {t.projectName}
          </label>
          <input id="dc-name" className="field font-mono" dir="ltr" value={projectName} onChange={(e) => setProjectName(e.target.value)} placeholder="my-stack" spellCheck={false} />
        </div>
        <Check label={t.version} v={version} set={setVersion} />
      </Controls>
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,0.9fr)]">
        <div className="min-w-0 space-y-4">
          {forms.map((f, i) => (
            <Panel key={i} className="min-w-0 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-text-primary">{fmt(t.serviceN, { n: i + 1, name: f.name || "?" })}</h2>
                <IconButton label={c.remove} variant="ghost" size="sm" disabled={forms.length <= 1} onClick={() => setForms(forms.filter((_, j) => j !== i))}>
                  <Trash2 className="h-4 w-4" />
                </IconButton>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <Text id={`dc-${i}-name`} label={t.name} v={f.name} set={(name) => upd(i, { name })} ph="web" />
                <Text id={`dc-${i}-image`} label={t.image} v={f.image} set={(image) => upd(i, { image })} ph="nginx:1.27" />
                <Text id={`dc-${i}-build`} label={t.build} v={f.build} set={(build) => upd(i, { build })} ph="." hint={t.buildHint} />
                <Select label={t.restart} value={f.restart} onChange={(restart) => upd(i, { restart })} options={restartOpts} />
                <Text id={`dc-${i}-ports`} label={t.ports} v={f.ports} set={(ports) => upd(i, { ports })} ph={"8080:80\n443:443"} area hint={t.portsHint} />
                <Text id={`dc-${i}-vol`} label={t.volumes} v={f.volumes} set={(volumes) => upd(i, { volumes })} ph={"./data:/data\nnamed:/var/lib"} area hint={t.volumesHint} />
                <Text id={`dc-${i}-env`} label={t.env} v={f.env} set={(env) => upd(i, { env })} ph={"KEY=value"} area hint={t.envHint} />
                <Text id={`dc-${i}-dep`} label={t.dependsOn} v={f.dependsOn} set={(dependsOn) => upd(i, { dependsOn })} ph="db" area />
                <Text id={`dc-${i}-cmd`} label={t.command} v={f.command} set={(command) => upd(i, { command })} ph="npm start" />
                <Text id={`dc-${i}-cn`} label={t.containerName} v={f.containerName} set={(containerName) => upd(i, { containerName })} />
                <Text id={`dc-${i}-envf`} label={t.envFile} v={f.envFile} set={(envFile) => upd(i, { envFile })} ph=".env" />
                <Text id={`dc-${i}-net`} label={t.networks} v={f.networks} set={(networks) => upd(i, { networks })} ph="backend" />
                <div className="sm:col-span-2">
                  <Text id={`dc-${i}-hc`} label={t.healthcheck} v={f.healthcheck} set={(healthcheck) => upd(i, { healthcheck })} ph="curl -f http://localhost/ || exit 1" hint={t.healthHint} />
                </div>
              </div>
            </Panel>
          ))}
          <Button type="button" variant="secondary" onClick={() => setForms([...forms, blank(`service${forms.length + 1}`)])}>
            <Plus className="h-4 w-4" /> {t.addService}
          </Button>
        </div>
        <div className="min-w-0 space-y-3 xl:sticky xl:top-4 xl:self-start">
          <CodeTabs c={c} maxH="max-h-[70vh]" tabs={[{ id: "yaml", label: "docker-compose.yml", code: r.yaml, filename: "docker-compose.yml" }]} />
          {r.issues.length > 0 ? (
            <ul className="space-y-1 rounded-xl border border-semantic-warning/40 p-3 text-sm text-semantic-warning">
              {r.issues.map((x, i) => (
                <li key={i}>{x}</li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-semantic-success">{t.noIssues}</p>
          )}
          <p className="text-xs text-text-tertiary">{t.runHint}</p>
        </div>
      </div>
    </div>
  );
}
