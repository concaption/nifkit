"use client";
// AI prompt library (300 public-domain prompts, bundled) and a private prompt stash, encrypted in the browser with the
// key vault (store.ts). Fill-in {{variables}}, swap in your own request, copy or open in AI chat. No network.
// Research and spec: memory/discovery/tool-research/prompt-library.md.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { MessageCircle, Plus, Star, Trash2, X } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { SearchInput } from "@/components/ui/SearchInput";
import { Textarea } from "@/components/ui/Textarea";
import { ChipGroup, CopyButton, download, fmt, MoreOptions, Segmented, type ToolProps, useUrlState } from "./kit";
import { UnlockForm, useVault, vaultStrings } from "./kit-vault";
import { CATS, exportJson, fill, firstRequest, importPrompts, loadLibrary, parseTags, searchPrompts, variables, type LibPrompt, type MyPrompt } from "./_tk-byok/prompts";
import { clearItems, getSaveMode, listItems, newId, putItem, removeItem, setSaveMode, type SaveMode } from "./_tk-byok/store";
import { byokErrorText } from "./_tk-byok/ui";

const COLL = "prompts";
type Tab = "library" | "mine";
type Sel = { kind: "lib"; p: LibPrompt } | { kind: "mine"; p: MyPrompt } | { kind: "new"; p: MyPrompt };
const PAGE = 40;

export default function PromptLibrary({ t, c }: ToolProps) {
  const v = useVault();
  const vs = vaultStrings(c);
  const [tab, setTab] = useState<Tab>("library");
  const [cat, setCat] = useState("all");
  useUrlState({
    tab: { value: tab, set: (x) => (x === "library" || x === "mine") && setTab(x), default: "library" },
    cat: { value: cat, set: (x) => (x === "all" || (CATS as readonly string[]).includes(x)) && setCat(x), default: "all" },
  });
  const [q, setQ] = useState("");
  const [lib, setLib] = useState<LibPrompt[]>([]);
  const [mine, setMine] = useState<MyPrompt[]>([]);
  const [locked, setLocked] = useState(0);
  const [mode, setMode] = useState<SaveMode>("device");
  const [tag, setTag] = useState("");
  const [shown, setShown] = useState(PAGE);
  const [sel, setSel] = useState<Sel | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const fileIn = useRef<HTMLInputElement>(null);
  const top = useRef<HTMLDivElement>(null);

  const reload = useCallback(async () => {
    const r = await listItems<MyPrompt>(COLL);
    setMine(r.items);
    setLocked(r.locked);
  }, []);
  useEffect(() => {
    loadLibrary().then(setLib);
    setMode(getSaveMode(COLL));
    reload();
  }, [reload]);
  useEffect(() => {
    reload();
  }, [v.locked, reload]);
  useEffect(() => setShown(PAGE), [q, cat, tab, tag]);

  const tags = useMemo(() => [...new Set(mine.flatMap((p) => p.tags))].sort(), [mine]);
  const libList = useMemo(() => searchPrompts(cat === "all" ? lib : lib.filter((p) => p.cat === cat), q), [lib, cat, q]);
  const mineList = useMemo(() => {
    const base = tag === "★" ? mine.filter((p) => p.fav) : tag ? mine.filter((p) => p.tags.includes(tag)) : mine;
    const r = searchPrompts(base, q);
    return q ? r : [...r].sort((a, b) => Number(!!b.fav) - Number(!!a.fav) || b.updated - a.updated);
  }, [mine, tag, q]);

  function open(s: Sel) {
    setSel(s);
    setNote(null);
    top.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }
  async function save(p: MyPrompt, msg?: string) {
    setErr(null);
    try {
      const next = { ...p, updated: Date.now() };
      await putItem(COLL, next);
      await reload();
      setSel((s) => (s && s.p.id === p.id ? { kind: "mine", p: next } : s));
      if (msg) setNote(msg);
      return true;
    } catch (e) {
      setErr(byokErrorText(e, c, "vault"));
      return false;
    }
  }
  async function importFile(f: File) {
    try {
      const list = importPrompts(await f.text(), newId);
      for (const p of list) await putItem(COLL, p);
      await reload();
      setNote(fmt(t.importedN, { n: list.length }));
    } catch (e) {
      setErr(e instanceof Error && /column|JSON|Unexpected/i.test(e.message) ? t.importBad : (byokErrorText(e, c, "vault") ?? t.importBad));
    }
  }

  const list = tab === "library" ? libList : mineList;
  return (
    <div className="space-y-4" ref={top}>
      {sel && <Detail key={sel.kind + sel.p.id} sel={sel} t={t} c={c} onClose={() => setSel(null)} onSave={save} onDelete={async (id) => (await removeItem(COLL, id), await reload(), setSel(null))} note={note} />}

      <div className="panel space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <Segmented
            label={t.show}
            value={tab}
            onChange={(x) => (setTab(x), setSel(null))}
            options={[
              { value: "library" as const, label: fmt(t.tabLibrary, { n: lib.length || 300 }) },
              { value: "mine" as const, label: fmt(t.tabMine, { n: mine.length }) },
            ]}
          />
          <Button type="button" size="sm" variant="secondary" className="ms-auto gap-1.5" onClick={() => (setTab("mine"), open({ kind: "new", p: { id: newId(), title: "", body: "", tags: [], created: Date.now(), updated: Date.now() } }))}>
            <Plus size={14} aria-hidden="true" />
            {t.newPrompt}
          </Button>
        </div>
        <SearchInput value={q} onChange={setQ} placeholder={tab === "library" ? t.searchLib : t.searchMine} ariaLabel={t.search} debounceMs={150} clearLabel={c.clear} />
        {tab === "library" ? (
          <ChipGroup label={t.category} showLabel="inline" size="sm" value={cat} onChange={setCat} options={["all", ...CATS].map((x) => ({ value: x, label: t["cat_" + x] }))} />
        ) : (
          (tags.length > 0 || mine.some((p) => p.fav)) && <ChipGroup label={t.tags} showLabel="inline" size="sm" value={tag} onChange={setTag} options={[{ value: "", label: t.allTags }, { value: "★", label: t.favs }, ...tags.map((x) => ({ value: x, label: "#" + x }))]} />
        )}
        {err && (
          <p role="alert" className="text-sm text-semantic-error">
            {err}
          </p>
        )}
      </div>

      {tab === "mine" && locked > 0 && (
        <div className="panel space-y-2">
          <p className="text-sm text-text-secondary">{fmt(t.lockedN, { n: locked })}</p>
          <UnlockForm s={vs} />
        </div>
      )}

      <section aria-live="polite" className="space-y-2">
        {!list.length && <p className="rounded-2xl border border-dashed border-border px-4 py-8 text-center text-sm text-text-tertiary">{tab === "mine" && !mine.length ? t.emptyMine : t.none}</p>}
        <ul className="grid gap-2 sm:grid-cols-2">
          {list.slice(0, shown).map((p) => {
            const isLib = "cat" in p;
            return (
              <li key={p.id}>
                <button type="button" onClick={() => open(isLib ? { kind: "lib", p: p as LibPrompt } : { kind: "mine", p: p as MyPrompt })} className={`block h-full w-full rounded-2xl border bg-surface-card p-3 text-start hover:border-brand-primary focus-visible:outline-2 focus-visible:outline-brand-primary ${sel?.p.id === p.id ? "border-brand-primary" : "border-border"}`}>
                  <span className="flex items-center gap-1.5 text-sm font-semibold text-text-primary" dir="auto">
                    {!isLib && (p as MyPrompt).fav && <Star size={13} aria-label={t.fav} className="shrink-0 text-semantic-warning" />}
                    <span className="truncate">{p.title}</span>
                  </span>
                  <span className="mt-1 line-clamp-2 block text-xs text-text-tertiary" dir="auto">
                    {p.body}
                  </span>
                  <span className="mt-1.5 block text-[11px] text-text-tertiary">{isLib ? t["cat_" + (p as LibPrompt).cat] : (p as MyPrompt).tags.map((x) => "#" + x).join(" ")}</span>
                </button>
              </li>
            );
          })}
        </ul>
        {list.length > shown && (
          <div className="flex justify-center">
            <Button type="button" variant="secondary" onClick={() => setShown((n) => n + PAGE)}>
              {fmt(t.showMore, { n: list.length - shown })}
            </Button>
          </div>
        )}
      </section>

      {tab === "mine" && (
        <MoreOptions c={c}>
          <div className="space-y-3">
            <ChipGroup
              label={t.keep}
              showLabel
              size="sm"
              value={mode}
              onChange={async (m) => {
                try {
                  await setSaveMode(COLL, m);
                  setMode(m);
                  await reload();
                  setErr(null);
                } catch (e) {
                  setErr(byokErrorText(e, c, "vault"));
                }
              }}
              options={[
                { value: "off" as SaveMode, label: t.keepOff },
                { value: "device" as SaveMode, label: t.keepDevice },
                { value: "passphrase" as SaveMode, label: t.keepPass },
              ]}
            />
            <p className="text-xs text-text-tertiary">{mode === "off" ? t.keepOffHint : mode === "passphrase" ? t.keepPassHint : t.keepDeviceHint}</p>
            <div className="flex flex-wrap gap-2">
              <Button type="button" size="sm" variant="secondary" onClick={() => fileIn.current?.click()}>
                {t.import}
              </Button>
              <Button type="button" size="sm" variant="secondary" disabled={!mine.length} onClick={() => download(exportJson(mine), "my-prompts.json", "application/json")}>
                {t.export}
              </Button>
              <Button type="button" size="sm" variant="ghost" className="gap-1.5" disabled={!mine.length} onClick={async () => window.confirm(t.deleteAllConfirm) && (await clearItems(COLL), await reload(), setSel(null))}>
                <Trash2 size={13} aria-hidden="true" />
                {t.deleteAll}
              </Button>
              <input
                ref={fileIn}
                type="file"
                accept=".json,.csv,application/json,text/csv"
                hidden
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = "";
                  if (f) importFile(f);
                }}
              />
            </div>
          </div>
        </MoreOptions>
      )}
      <p className="text-xs text-text-tertiary">{t.privacy}</p>
    </div>
  );
}

function Detail({ sel, t, c, onClose, onSave, onDelete, note }: { sel: Sel; t: Record<string, string>; c: Record<string, string>; onClose: () => void; onSave: (p: MyPrompt, msg?: string) => Promise<boolean>; onDelete: (id: string) => Promise<void>; note: string | null }) {
  const [editing, setEditing] = useState(sel.kind === "new");
  const [title, setTitle] = useState(sel.p.title);
  const [body, setBody] = useState(sel.p.body);
  const [tagText, setTagText] = useState(sel.kind === "lib" ? "" : sel.p.tags.join(", "));
  const [vals, setVals] = useState<Record<string, string>>({});
  const [req, setReq] = useState("");
  const vars = variables(body);
  const fr = firstRequest(body);
  const final = fill(fr ? fr.withRequest(req) : body, vals);

  function toChat() {
    try {
      localStorage.setItem("nifkit:chat:handoff", JSON.stringify({ prompt: final }));
    } catch {}
    if (sel.kind === "mine") void onSave({ ...sel.p, uses: (sel.p.uses ?? 0) + 1 });
    window.open(`/${location.pathname.split("/")[1] || "en"}/ai-chat`, "_blank", "noopener");
  }
  async function saveEdit() {
    if (!body.trim()) return;
    const base: MyPrompt = sel.kind === "lib" ? { id: newId(), title, body, tags: [], created: Date.now(), updated: Date.now() } : sel.p;
    if (await onSave({ ...base, title: title.trim() || body.trim().split("\n")[0].slice(0, 60), body, tags: parseTags(tagText) }, t.saved)) setEditing(false);
  }

  return (
    <section className="panel space-y-3" aria-label={title || t.newPrompt} onKeyDown={(e) => e.key === "Escape" && !editing && onClose()}>
      <div className="flex items-start gap-2">
        <h2 className="min-w-0 flex-1 text-base font-semibold text-text-primary" dir="auto">
          {sel.kind === "new" ? t.newPrompt : title}
        </h2>
        {sel.kind === "mine" && (
          <IconButton size="sm" label={sel.p.fav ? t.unfav : t.fav} onClick={() => onSave({ ...sel.p, fav: !sel.p.fav })}>
            <Star size={14} aria-hidden="true" className={sel.p.fav ? "text-semantic-warning" : ""} />
          </IconButton>
        )}
        <IconButton size="sm" label={c.close ?? t.close} onClick={onClose}>
          <X size={14} aria-hidden="true" />
        </IconButton>
      </div>

      {editing ? (
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            saveEdit();
          }}
        >
          <Input label={t.title} dir="auto" value={title} onChange={(e) => setTitle(e.target.value)} placeholder={t.titlePh} />
          <Textarea label={t.body} rows={8} dir="auto" value={body} onChange={(e) => setBody(e.target.value)} placeholder={t.bodyPh} onKeyDown={(e) => e.key === "Enter" && (e.ctrlKey || e.metaKey) && (e.preventDefault(), saveEdit())} />
          <p className="text-xs text-text-tertiary">{t.varsHint}</p>
          <Input label={t.tagsLabel} dir="auto" value={tagText} onChange={(e) => setTagText(e.target.value)} placeholder="email, work" />
          <div className="flex flex-wrap gap-2">
            <Button type="submit" variant="primary" disabled={!body.trim()}>
              {t.save}
            </Button>
            {sel.kind !== "new" && (
              <Button type="button" variant="ghost" onClick={() => (setEditing(false), setTitle(sel.p.title), setBody(sel.p.body))}>
                {t.cancel}
              </Button>
            )}
          </div>
        </form>
      ) : (
        <>
          <p className="max-h-60 overflow-auto whitespace-pre-wrap rounded-xl bg-surface-section p-3 text-sm text-text-secondary" dir="auto">
            {body}
          </p>
          {fr && <Input label={t.yourRequest} dir="auto" value={req} onChange={(e) => setReq(e.target.value)} placeholder={fr.example} />}
          {vars.length > 0 && (
            <div className="grid gap-3 sm:grid-cols-2">
              {vars.map((k) => (
                <Input key={k} label={k} dir="auto" value={vals[k] ?? ""} onChange={(e) => setVals((x) => ({ ...x, [k]: e.target.value }))} />
              ))}
            </div>
          )}
          {(fr || vars.length > 0) && final !== body && (
            <p className="whitespace-pre-wrap rounded-xl border border-border p-3 text-xs text-text-tertiary" dir="auto">
              {final}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <CopyButton text={final} c={c} variant="primary" />
            <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={toChat}>
              <MessageCircle size={14} aria-hidden="true" />
              {t.useInChat}
            </Button>
            {sel.kind === "lib" ? (
              <Button type="button" size="sm" variant="ghost" onClick={() => onSave({ id: newId(), title, body: final, tags: [sel.p.cat], created: Date.now(), updated: Date.now() }, t.savedToMine)}>
                {t.saveToMine}
              </Button>
            ) : (
              <>
                <Button type="button" size="sm" variant="ghost" onClick={() => setEditing(true)}>
                  {t.edit}
                </Button>
                <Button type="button" size="sm" variant="ghost" className="gap-1" onClick={() => window.confirm(t.deleteConfirm) && onDelete(sel.p.id)}>
                  <Trash2 size={13} aria-hidden="true" />
                  {t.delete}
                </Button>
              </>
            )}
          </div>
          {sel.kind === "lib" && <p className="text-[11px] text-text-tertiary">{t.libSource}</p>}
        </>
      )}
      {note && (
        <p role="status" className="text-xs text-semantic-success">
          {note}
        </p>
      )}
    </section>
  );
}
