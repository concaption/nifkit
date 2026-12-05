"use client";
// Dialogs: import, code snippets, environments, save-as, collection/folder settings and confirm.
import { useEffect, useMemo, useState } from "react";
import { Copy, Download, Plus, Trash2 } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { cn } from "@/lib/utils";
import { copyText, download, ErrorText, FileDrop, fmt, Segmented } from "../kit";
import { Dialog } from "../_ed-code-editor/shell";
import { AuthEditor } from "./AuthEditor";
import { CodeArea } from "./CodeArea";
import { generate, LANGS, type LangId } from "./codegen";
import type { VarLookup } from "./cmx";
import { KvTable } from "./KvTable";
import { exportEnv } from "./postman";
import type { Spec } from "./prepare";
import { ScriptEditor } from "./RequestPane";
import { folderOptions, type Container } from "./tree";
import { uid, type Auth, type Collection, type Env, type KV } from "./types";
import type { VarScope } from "./vars";

type T = Record<string, string>;

export function ImportDialog({ open, onClose, t, c, onImport }: { open: boolean; onClose: () => void; t: T; c: T; onImport: (text: string, name: string) => Promise<string | null> }) {
  const [text, setText] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open) {
      setErr(null);
      setText("");
    }
  }, [open]);
  const run = async (s: string, name: string) => {
    setBusy(true);
    setErr(null);
    const e = await onImport(s, name);
    setBusy(false);
    if (e) setErr(e);
  };
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={t.importTitle}
      closeLabel={c.clear}
      wide
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t.cancel}
          </Button>
          <Button data-primary="" isLoading={busy} disabled={!text.trim()} onClick={() => run(text, "")}>
            {t.import}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <p className="text-sm text-text-secondary">{t.importFormats}</p>
        <FileDrop accept=".json,.yaml,.yml,.har,.txt,.sh,application/json" c={c} hint={t.importDropHint} compact onFiles={async (f) => run(await f[0].text(), f[0].name)} />
        <label className="block space-y-1.5">
          <span className="label">{t.importPaste}</span>
          <textarea dir="ltr" className="code-field min-h-40" value={text} onChange={(e) => setText(e.target.value)} placeholder={"curl https://api.example.com/users -H 'Accept: application/json'"} />
        </label>
        <ErrorText msg={err} />
      </div>
    </Dialog>
  );
}

export function CodeDialog({ open, onClose, t, c, spec, lang, setLang }: { open: boolean; onClose: () => void; t: T; c: T; spec: Spec | null; lang: LangId; setLang: (l: LangId) => void }) {
  const code = useMemo(() => (open && spec ? generate(lang, spec) : ""), [open, spec, lang]);
  const meta = LANGS.find((l) => l.id === lang)!;
  return (
    <Dialog open={open} onClose={onClose} title={t.codeTitle} closeLabel={t.close} wide>
      <div className="space-y-3">
        <div className="flex flex-wrap items-end gap-2">
          <div className="w-60">
            <Select label={t.language} value={lang} onChange={(v) => setLang(v as LangId)} options={LANGS.map((l) => ({ value: l.id, label: l.label }))} />
          </div>
          <div className="ms-auto flex gap-1.5">
            <Button size="sm" variant="secondary" className="gap-1.5" onClick={() => copyText(code)}>
              <Copy size={14} aria-hidden="true" />
              {c.copy}
            </Button>
            <Button size="sm" variant="secondary" className="gap-1.5" onClick={() => download(code, `request.${meta.ext}`)}>
              <Download size={14} aria-hidden="true" />
              {c.download}
            </Button>
          </div>
        </div>
        {spec ? <CodeArea className="h-[50vh]" lang={meta.cm as never} readOnly value={code} label={t.codeTitle} labels={{ unresolved: t.varUnresolved, secret: t.secretValue }} wrap={false} /> : <p className="text-sm text-semantic-error">{t.codeError}</p>}
        <p className="text-xs text-text-tertiary">{t.codeNote}</p>
      </div>
    </Dialog>
  );
}

export function EnvDialog({
  open,
  onClose,
  t,
  envs,
  globals,
  activeEnv,
  onEnvs,
  onGlobals,
  onActivate,
  onImport,
}: {
  open: boolean;
  onClose: () => void;
  t: T;
  envs: Env[];
  globals: KV[];
  activeEnv: string | null;
  onEnvs: (e: Env[]) => void;
  onGlobals: (g: KV[]) => void;
  onActivate: (id: string | null) => void;
  onImport: () => void;
}) {
  const [sel, setSel] = useState<string>("globals");
  useEffect(() => {
    if (open) setSel(activeEnv ?? envs[0]?.id ?? "globals");
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const env = envs.find((e) => e.id === sel) ?? null;
  const setEnv = (p: Partial<Env>) => onEnvs(envs.map((e) => (e.id === sel ? { ...e, ...p } : e)));
  return (
    <Dialog open={open} onClose={onClose} title={t.environments} closeLabel={t.close} wide>
      <div className="grid gap-4 sm:grid-cols-[180px_1fr]">
        <div className="space-y-1">
          <button type="button" onClick={() => setSel("globals")} className={cn("flex w-full items-center rounded-lg px-2 py-1.5 text-start text-[13px]", sel === "globals" ? "bg-brand-primary-light text-text-primary" : "text-text-secondary hover:bg-surface-section")}>
            {t.globals}
          </button>
          <div className="my-1 h-px bg-border" />
          {envs.map((e) => (
            <button key={e.id} type="button" onClick={() => setSel(e.id)} className={cn("flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-start text-[13px]", sel === e.id ? "bg-brand-primary-light text-text-primary" : "text-text-secondary hover:bg-surface-section")}>
              <span className={cn("h-1.5 w-1.5 shrink-0 rounded-full", activeEnv === e.id ? "bg-semantic-success" : "bg-transparent")} aria-hidden="true" />
              <span className="truncate" dir="auto">
                {e.name}
              </span>
            </button>
          ))}
          <div className="flex flex-wrap gap-1 pt-1">
            <Button
              size="sm"
              variant="ghost"
              className="gap-1"
              onClick={() => {
                const e: Env = { id: uid(), name: fmt(t.newEnvName, { n: envs.length + 1 }), vars: [] };
                onEnvs([...envs, e]);
                setSel(e.id);
              }}
            >
              <Plus size={14} aria-hidden="true" />
              {t.newEnv}
            </Button>
            <Button size="sm" variant="ghost" onClick={onImport}>
              {t.import}
            </Button>
          </div>
        </div>
        <div className="min-w-0 space-y-3">
          {sel === "globals" ? (
            <>
              <p className="text-xs text-text-tertiary">{t.globalsHint}</p>
              <KvTable label={t.variables} mode="vars" rows={globals} onChange={onGlobals} t={t} />
              <Button size="sm" variant="secondary" className="gap-1.5" onClick={() => download(exportEnv({ id: "globals", name: "Globals", vars: globals }, "globals"), "globals.postman_globals.json", "application/json")}>
                <Download size={14} aria-hidden="true" />
                {t.exportJson}
              </Button>
            </>
          ) : env ? (
            <>
              <div className="flex flex-wrap items-end gap-2">
                <div className="min-w-0 flex-1">
                  <Input label={t.name} value={env.name} onChange={(e) => setEnv({ name: e.target.value })} />
                </div>
                <Button size="sm" variant={activeEnv === env.id ? "secondary" : "primary"} onClick={() => onActivate(activeEnv === env.id ? null : env.id)}>
                  {activeEnv === env.id ? t.deactivate : t.activate}
                </Button>
              </div>
              <KvTable label={t.variables} mode="vars" rows={env.vars} onChange={(vars) => setEnv({ vars })} t={t} />
              <p className="text-xs text-text-tertiary">{t.secretHint}</p>
              <div className="flex flex-wrap gap-1.5">
                <Button size="sm" variant="secondary" className="gap-1.5" onClick={() => download(exportEnv(env), `${env.name.replace(/[^\w.-]+/g, "-")}.postman_environment.json`, "application/json")}>
                  <Download size={14} aria-hidden="true" />
                  {t.exportJson}
                </Button>
                <Button size="sm" variant="secondary" onClick={() => onEnvs([...envs, { ...structuredClone(env), id: uid(), name: `${env.name} ${t.copySuffix}` }])}>
                  {t.duplicate}
                </Button>
                <Button
                  size="sm"
                  variant="danger"
                  className="gap-1.5"
                  onClick={() => {
                    if (!confirm(fmt(t.confirmDeleteEnv, { name: env.name }))) return;
                    onEnvs(envs.filter((e) => e.id !== env.id));
                    if (activeEnv === env.id) onActivate(null);
                    setSel("globals");
                  }}
                >
                  <Trash2 size={14} aria-hidden="true" />
                  {t.delete}
                </Button>
              </div>
            </>
          ) : null}
        </div>
      </div>
    </Dialog>
  );
}

export function SaveDialog({ open, onClose, t, name, collections, onSave }: { open: boolean; onClose: () => void; t: T; name: string; collections: Collection[]; onSave: (name: string, target: { col: string | null; folder: string | null; newCol: string }) => void }) {
  const [n, setN] = useState(name);
  const [col, setCol] = useState<string>("");
  const [folder, setFolder] = useState<string>("");
  const [newCol, setNewCol] = useState("");
  useEffect(() => {
    if (!open) return;
    setN(name);
    setCol(collections[0]?.id ?? "__new");
    setFolder("");
    setNewCol(t.myCollection);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const c = collections.find((x) => x.id === col);
  const folders = c ? folderOptions(c) : [];
  const submit = () => onSave(n.trim() || t.untitled, { col: col === "__new" ? null : col, folder: folder || null, newCol: newCol.trim() || t.myCollection });
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={t.saveRequest}
      closeLabel={t.close}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t.cancel}
          </Button>
          <Button data-primary="" onClick={submit}>
            {t.save}
          </Button>
        </>
      }
    >
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <Input label={t.name} value={n} onChange={(e) => setN(e.target.value)} autoFocus />
        <Select
          label={t.collection}
          value={col}
          onChange={(v) => {
            setCol(v);
            setFolder("");
          }}
          options={[...collections.map((x) => ({ value: x.id, label: x.name })), { value: "__new", label: t.newCollectionOption }]}
        />
        {col === "__new" ? (
          <Input label={t.collectionName} value={newCol} onChange={(e) => setNewCol(e.target.value)} />
        ) : (
          folders.length > 1 && <Select label={t.folder} value={folder || col} onChange={(v) => setFolder(v === col ? "" : v)} options={folders.map((f) => ({ value: f.id, label: f.label }))} />
        )}
      </form>
    </Dialog>
  );
}

export function ContainerDialog({
  open,
  onClose,
  t,
  target,
  isCollection,
  onChange,
  scope,
  vars,
  varsKey,
  parentChain,
}: {
  open: boolean;
  onClose: () => void;
  t: T;
  target: Container | null;
  isCollection: boolean;
  onChange: (p: Partial<Collection>) => void;
  scope: VarScope;
  vars: VarLookup;
  varsKey: string;
  parentChain: Container[];
}) {
  const [tab, setTab] = useState<"auth" | "vars" | "scripts" | "desc">("auth");
  const [phase, setPhase] = useState<"pre" | "test">("pre");
  useEffect(() => {
    if (open) setTab("auth");
  }, [open]);
  if (!target) return null;
  let inherited = t.inheritsNothing;
  for (let i = parentChain.length - 1; i >= 0; i--)
    if (parentChain[i].auth.type !== "inherit") {
      inherited = fmt(t.inheritsFrom, { name: parentChain[i].name, type: t[`authShort_${parentChain[i].auth.type}`] ?? parentChain[i].auth.type });
      break;
    }
  const tabs = [
    { value: "auth" as const, label: t.auth },
    ...(isCollection ? [{ value: "vars" as const, label: t.variables }] : []),
    { value: "scripts" as const, label: t.scripts },
    { value: "desc" as const, label: t.description },
  ];
  return (
    <Dialog open={open} onClose={onClose} title={fmt(isCollection ? t.collectionSettingsOf : t.folderSettingsOf, { name: target.name })} closeLabel={t.close} wide>
      <div className="space-y-4">
        <Segmented value={tab} onChange={setTab} label={t.settings} options={tabs} />
        {tab === "auth" && (
          <>
            <p className="text-xs text-text-tertiary">{isCollection ? t.colAuthHint : t.folderAuthHint}</p>
            <AuthEditor auth={target.auth} onChange={(auth: Auth) => onChange({ auth })} t={t} allowInherit={!isCollection} inherited={inherited} scope={scope} />
          </>
        )}
        {tab === "vars" && isCollection && (
          <>
            <p className="text-xs text-text-tertiary">{t.colVarsHint}</p>
            <KvTable label={t.variables} mode="vars" rows={(target as Collection).vars} onChange={(v) => onChange({ vars: v })} t={t} />
          </>
        )}
        {tab === "scripts" && (
          <div className="h-[50vh]">
            <p className="mb-2 text-xs text-text-tertiary">{t.containerScriptsHint}</p>
            <ScriptEditor t={t} phase={phase} setPhase={setPhase} pre={target.pre} test={target.test} onChange={(k, v) => onChange({ [k]: v })} vars={vars} varsKey={varsKey} labels={{ unresolved: t.varUnresolved, secret: t.secretValue }} />
          </div>
        )}
        {tab === "desc" && (
          <label className="block space-y-1.5">
            <span className="label">{t.description}</span>
            <textarea dir="auto" className="field min-h-40" value={target.desc} onChange={(e) => onChange({ desc: e.target.value })} />
          </label>
        )}
      </div>
    </Dialog>
  );
}

export function ConfirmDialog({ open, title, text, t, actions, onClose }: { open: boolean; title: string; text: string; t: T; actions: { label: string; variant?: "primary" | "secondary" | "danger" | "ghost"; run: () => void }[]; onClose: () => void }) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={title}
      closeLabel={t.close}
      footer={actions.map((a, i) => (
        <Button key={i} data-primary={i === actions.length - 1 ? "" : undefined} variant={a.variant ?? "secondary"} onClick={a.run}>
          {a.label}
        </Button>
      ))}
    >
      <p className="text-sm text-text-secondary">{text}</p>
    </Dialog>
  );
}

