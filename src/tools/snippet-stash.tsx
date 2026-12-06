"use client";
// Code snippet stash: a private, tagged, searchable snippet library with syntax highlighting and {{placeholders}}.
// Research and spec: memory/discovery/tool-research/snippet-stash.md. Storage: _tk-rc-dev/snippet-store.ts
// (IndexedDB, encrypted with the key vault's device or passphrase key, or this tab only).
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Copy, Pencil, Pin, PinOff, Plus, Trash2, Upload } from "@/components/icons";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { SearchInput } from "@/components/ui/SearchInput";
import { Select } from "@/components/ui/Select";
import { ChipGroup, CopyButton, Disclosure, DownloadButton, EmptyState, ErrorText, copyText, fmt, useUrlState, type ToolProps } from "./kit";
import { UnlockForm, VaultManager, useVault, vaultErrorText, vaultStrings } from "./kit-vault";
import { SNIP_LANGS, highlight, langLabel, parserFor } from "./_tk-rc-dev/highlight";
import { MAX_CODE, SAMPLES, detectLang, exportJson, fileNameOf, fill, importJson, mergeSnippets, newSnippetId, parseTags, placeholders, searchSnippets, tagCounts, type Snippet } from "./_tk-rc-dev/snippets";
import { deleteAllSnippets, deleteSnippet, getStashMode, loadSnippets, markSeeded, saveSnippet, setStashMode, wasSeeded, type StashMode } from "./_tk-rc-dev/snippet-store";
import { isTyping } from "./_tk-rc-dev/print";

type Parser = Awaited<ReturnType<typeof parserFor>>;
const LANG_IDS = SNIP_LANGS.map((l) => l.id);
const blank = (): Snippet => ({ id: newSnippetId(), title: "", lang: "plain", tags: [], code: "", notes: "", created: Date.now(), updated: Date.now(), used: 0, pinned: false });

export default function SnippetStash({ t, c }: ToolProps) {
  const vs = useMemo(() => vaultStrings(c), [c]);
  const vault = useVault();
  const [items, setItems] = useState<Snippet[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [locked, setLocked] = useState(0);
  const [storage, setStorage] = useState(true);
  const [mode, setMode] = useState<StashMode>("device");
  const [needPass, setNeedPass] = useState(false);
  const [q, setQ] = useState("");
  const [lang, setLang] = useState("all");
  const [selId, setSelId] = useState<string | null>(null);
  const [draft, setDraft] = useState<Snippet | null>(null);
  const [langTouched, setLangTouched] = useState(false);
  const [tagText, setTagText] = useState("");
  const [vals, setVals] = useState<Record<string, Record<string, string>>>({});
  const [removed, setRemoved] = useState<Snippet | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [parser, setParser] = useState<{ id: string; p: Parser } | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const codeRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  useUrlState({ q: { value: q, set: setQ, default: "", maxLen: 200 } });

  const reload = useCallback(async () => {
    const r = await loadSnippets();
    let list = r.items;
    if (!list.length && !r.locked && !wasSeeded()) list = SAMPLES.map((s) => ({ ...s }));
    setItems(list);
    setLocked(r.locked);
    setStorage(r.storage);
    setLoaded(true);
  }, []);
  useEffect(() => {
    setMode(getStashMode());
    reload();
    window.addEventListener("nifkit:vault", reload);
    return () => window.removeEventListener("nifkit:vault", reload);
  }, [reload]);

  useEffect(() => {
    if (!note) return;
    const id = setTimeout(() => setNote(null), 2500);
    return () => clearTimeout(id);
  }, [note]);

  const fail = (e: unknown) => setErr(vaultErrorText(e, vs));
  /** Samples become real records the first time the library changes, so deleting one sticks. */
  const seed = (cur: Snippet[]) => {
    if (wasSeeded()) return;
    markSeeded();
    for (const s of cur) if (s.sample) saveSnippet(s).catch(() => {});
  };
  const persist = (s: Snippet) => {
    seed(items);
    setItems((xs) => (xs.some((x) => x.id === s.id) ? xs.map((x) => (x.id === s.id ? s : x)) : [s, ...xs]));
    saveSnippet(s).then(() => setErr(null), fail);
  };

  const shown = useMemo(() => searchSnippets(lang === "all" ? items : items.filter((s) => s.lang === lang), q, langLabel), [items, q, lang]);
  const tags = useMemo(() => tagCounts(items).slice(0, 24), [items]);
  const langsUsed = useMemo(() => [...new Set(items.map((s) => s.lang))], [items]);
  const sel = items.find((s) => s.id === selId) ?? (draft ? null : shown[0] ?? null);
  const selTagTokens = useMemo(() => q.toLowerCase().split(/\s+/).filter((x) => x.startsWith("tag:")).map((x) => x.slice(4)), [q]);

  // Parser for the snippet on screen.
  const viewLang = draft?.lang ?? sel?.lang ?? "plain";
  useEffect(() => {
    let live = true;
    parserFor(viewLang).then((p) => live && setParser({ id: viewLang, p }));
    return () => {
      live = false;
    };
  }, [viewLang]);

  const startNew = (code = "") => {
    const s = blank();
    if (code) {
      s.code = code.slice(0, MAX_CODE);
      s.lang = detectLang(code);
    }
    setDraft(s);
    setTagText("");
    setLangTouched(false);
    setTimeout(() => codeRef.current?.focus(), 30);
  };
  const startEdit = (s: Snippet) => {
    setDraft({ ...s });
    setTagText(s.tags.join(", "));
    setLangTouched(true);
    setTimeout(() => codeRef.current?.focus(), 30);
  };
  const saveDraft = () => {
    if (!draft || !draft.code.trim()) return;
    const s: Snippet = { ...draft, title: draft.title.trim() || draft.code.trim().split("\n")[0].slice(0, 60), tags: parseTags(tagText), updated: Date.now(), sample: undefined };
    persist(s);
    setSelId(s.id);
    setDraft(null);
  };
  const remove = (s: Snippet) => {
    seed(items);
    setItems((xs) => xs.filter((x) => x.id !== s.id));
    setRemoved(s);
    if (selId === s.id) setSelId(null);
    deleteSnippet(s.id);
  };
  const undoRemove = () => {
    if (!removed) return;
    persist(removed);
    setSelId(removed.id);
    setRemoved(null);
  };
  const filled = (s: Snippet) => fill(s.code, vals[s.id] ?? {});
  const copySel = async (s: Snippet, raw = false) => {
    await copyText(raw ? s.code : filled(s));
    persist({ ...s, used: Date.now() });
    setNote(fmt(t.copiedTitle, { title: s.title }));
  };
  const toggleTag = (tag: string) => {
    const tok = "tag:" + tag;
    const parts = q.split(/\s+/).filter(Boolean);
    setQ(parts.includes(tok) ? parts.filter((p) => p !== tok).join(" ") : [...parts, tok].join(" "));
  };

  // Keyboard: / search, N new, C copy, E edit, arrows move, Ctrl/Cmd+S save, Escape leaves the editor.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s" && draft) {
        e.preventDefault();
        saveDraft();
        return;
      }
      if (e.key === "Escape" && draft) {
        setDraft(null);
        return;
      }
      if (isTyping(e) || e.ctrlKey || e.metaKey || e.altKey) return;
      if (draft) return;
      const k = e.key.toLowerCase();
      if (e.key === "/") {
        e.preventDefault();
        searchRef.current?.focus();
      } else if (k === "n") {
        e.preventDefault();
        startNew();
      } else if (k === "c" && sel) copySel(sel);
      else if (k === "e" && sel) {
        e.preventDefault();
        startEdit(sel);
      } else if ((e.key === "ArrowDown" || e.key === "ArrowUp") && shown.length && listRef.current?.contains(document.activeElement)) {
        e.preventDefault();
        const i = Math.max(0, shown.findIndex((s) => s.id === sel?.id));
        const next = shown[Math.min(shown.length - 1, Math.max(0, i + (e.key === "ArrowDown" ? 1 : -1)))];
        setSelId(next.id);
        (listRef.current?.querySelector(`[data-id="${CSS.escape(next.id)}"]`) as HTMLElement | null)?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const changeMode = async (m: StashMode) => {
    setErr(null);
    try {
      await setStashMode(m);
      setMode(m);
      setNeedPass(false);
      reload();
    } catch (e) {
      if (m === "passphrase" && !vault.hasPass) setNeedPass(true);
      else fail(e);
    }
  };

  const onImport = async (f: File) => {
    setErr(null);
    try {
      const incoming = importJson(await f.text(), LANG_IDS);
      const { changed } = mergeSnippets(items, incoming);
      seed(items);
      for (const s of changed) await saveSnippet(s).catch(() => {});
      setItems((xs) => mergeSnippets(xs, incoming).items);
      setNote(fmt(t.importedN, { n: changed.length }));
    } catch (e) {
      setErr(e instanceof Error && e.message === "empty" ? t.errImportEmpty : e instanceof Error && e.message === "json" ? t.errImportJson : vaultErrorText(e, vs));
    }
  };

  const phs = sel && !draft ? placeholders(sel.code) : [];
  const runs = useMemo(() => {
    if (!sel || draft) return [];
    const p = parser?.id === sel.lang ? parser.p : null;
    return highlight(sel.code, sel.lang, p);
  }, [sel, draft, parser]);
  const lineCount = sel ? sel.code.split("\n").length : 0;
  const langOptions = SNIP_LANGS.map((l) => ({ value: l.id, label: l.label }));

  return (
    <div className="space-y-4">
      {!storage && <ErrorText variant="panel" title={t.noStorage} msg={t.noStorageHint} />}
      {(locked > 0 || (mode === "passphrase" && vault.locked)) && (
        <div className="space-y-1">
          {locked > 0 && <p className="text-sm text-text-secondary">{fmt(t.lockedN, { n: locked })}</p>}
          <UnlockForm s={vs} />
        </div>
      )}
      {err && <ErrorText variant="panel" title={t.errTitle} msg={err} />}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,20rem)_minmax(0,1fr)]">
        <aside className="min-w-0 space-y-3" aria-label={t.library}>
          <div className="flex gap-2">
            <div
              className="min-w-0 flex-1"
              onKeyDown={(e) => {
                if (e.target !== searchRef.current) return;
                if (e.key === "Enter" && shown[0]) {
                  e.preventDefault();
                  setSelId(shown[0].id);
                  copySel(shown[0]);
                } else if (e.key === "ArrowDown" && shown[0]) {
                  e.preventDefault();
                  setSelId(shown[0].id);
                  (listRef.current?.querySelector("[data-id]") as HTMLElement | null)?.focus();
                }
              }}
            >
              <SearchInput inputRef={searchRef} value={q} onChange={setQ} placeholder={t.searchPh} ariaLabel={t.search} />
            </div>
            <Button variant="primary" className="shrink-0 gap-1.5" onClick={() => startNew()}>
              <Plus size={16} aria-hidden="true" />
              {t.new}
            </Button>
          </div>
          <div className="flex flex-wrap items-end gap-2">
            <Select size="sm" containerClassName="min-w-[10rem]" aria-label={t.language} value={lang} onChange={setLang} options={[{ value: "all", label: t.allLangs }, ...langOptions.filter((o) => langsUsed.includes(o.value))]} />
            <span className="pb-1 text-xs text-text-tertiary">{fmt(t.countN, { n: shown.length, total: items.length })}</span>
          </div>
          {tags.length > 0 && (
            <div className="flex flex-wrap gap-1.5" role="group" aria-label={t.tags}>
              {tags.map(([tag, n]) => {
                const on = selTagTokens.includes(tag);
                return (
                  <button key={tag} type="button" aria-pressed={on} onClick={() => toggleTag(tag)} className={`rounded-full border px-2.5 py-0.5 text-xs focus-visible:shadow-focus focus-visible:outline-none ${on ? "border-brand-primary bg-brand-primary/10 text-brand-primary" : "border-border text-text-secondary hover:border-border-hover"}`}>
                    #{tag} <span className="text-text-tertiary">{n}</span>
                  </button>
                );
              })}
            </div>
          )}
          {loaded && !shown.length ? (
            <EmptyState compact title={items.length ? t.noMatch : t.empty} action={items.length ? <Button size="sm" variant="ghost" onClick={() => (setQ(""), setLang("all"))}>{c.clear}</Button> : <Button size="sm" variant="secondary" onClick={() => startNew()}>{t.new}</Button>} />
          ) : (
            <ul ref={listRef} className="max-h-[28rem] space-y-1 overflow-auto lg:max-h-[36rem]" aria-label={t.library}>
              {shown.map((s) => {
                const active = !draft && sel?.id === s.id;
                return (
                  <li key={s.id}>
                    <button
                      type="button"
                      data-id={s.id}
                      aria-current={active ? "true" : undefined}
                      onClick={() => (setDraft(null), setSelId(s.id))}
                      onDoubleClick={() => copySel(s)}
                      className={`block w-full rounded-xl border px-3 py-2 text-start focus-visible:shadow-focus focus-visible:outline-none ${active ? "border-brand-primary bg-brand-primary/5" : "border-transparent hover:bg-surface-section"}`}
                    >
                      <span className="flex items-center gap-1.5 text-sm font-medium text-text-primary">
                        {s.pinned && <Pin size={12} aria-label={t.pinned} className="shrink-0 text-brand-primary" />}
                        <span className="truncate">{s.title}</span>
                      </span>
                      <span className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-text-tertiary">
                        <span>{langLabel(s.lang)}</span>
                        {s.tags.slice(0, 3).map((tg) => (
                          <span key={tg}>#{tg}</span>
                        ))}
                        {s.sample && <span className="text-semantic-warning">{t.sample}</span>}
                      </span>
                      <span dir="ltr" className="mt-1 block truncate font-mono text-xs text-text-secondary">
                        {s.code.split("\n").find((l) => l.trim()) ?? ""}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          {removed && (
            <p className="flex flex-wrap items-center gap-2 text-sm text-text-secondary" role="status">
              {fmt(t.deletedTitle, { title: removed.title })}
              <Button size="sm" variant="ghost" onClick={undoRemove}>
                {c.undo}
              </Button>
            </p>
          )}
          <Disclosure summary={t.storage} variant="card" bodyClassName="space-y-2 px-4 pb-4">
            <ChipGroup
              label={t.keep}
              showLabel
              size="sm"
              value={mode}
              onChange={changeMode}
              options={[
                { value: "off", label: t.keepOff },
                { value: "device", label: t.keepDevice },
                { value: "passphrase", label: t.keepPass },
              ]}
            />
            <p className="text-xs text-text-tertiary">{mode === "off" ? t.keepOffHint : mode === "passphrase" ? t.keepPassHint : t.keepDeviceHint}</p>
            {needPass && (
              <div className="space-y-2 rounded-xl border border-border p-3">
                <p className="text-sm text-text-secondary">{t.setPassFirst}</p>
                <VaultManager c={c} />
              </div>
            )}
            <div className="flex flex-wrap gap-2 border-t border-border pt-2">
              <DownloadButton data={items.some((s) => !s.sample) ? exportJson(items) : null} filename="snippets.json" c={c} label={t.exportAll} />
              <Button size="sm" variant="secondary" className="gap-1.5" onClick={() => fileRef.current?.click()}>
                <Upload size={15} aria-hidden="true" />
                {t.importJson}
              </Button>
              {items.length > 0 && (
                <Button size="sm" variant="ghost" className="gap-1.5" onClick={() => (markSeeded(), deleteAllSnippets(), setItems([]), setSelId(null))}>
                  <Trash2 size={14} aria-hidden="true" />
                  {t.deleteAll}
                </Button>
              )}
            </div>
            <p className="text-xs text-text-tertiary">{t.importHint}</p>
            <input
              ref={fileRef}
              type="file"
              hidden
              accept=".json,application/json"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) onImport(f);
                e.target.value = "";
              }}
            />
          </Disclosure>
        </aside>

        <section className="min-w-0 space-y-3" aria-label={draft ? t.editor : t.snippet}>
          {note && (
            <p className="text-sm text-semantic-success" role="status">
              {note}
            </p>
          )}
          {draft ? (
            <form
              className="space-y-3"
              onSubmit={(e) => {
                e.preventDefault();
                saveDraft();
              }}
            >
              <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_12rem]">
                <Input label={t.title} value={draft.title} maxLength={200} placeholder={t.titlePh} onChange={(e) => setDraft({ ...draft, title: e.target.value })} />
                <Select
                  label={t.language}
                  value={draft.lang}
                  onChange={(v) => {
                    setLangTouched(true);
                    setDraft({ ...draft, lang: v });
                  }}
                  options={langOptions}
                />
              </div>
              <div>
                <label htmlFor="ss-code" className="label">
                  {t.code}
                </label>
                <textarea
                  id="ss-code"
                  ref={codeRef}
                  dir="ltr"
                  spellCheck={false}
                  value={draft.code}
                  maxLength={MAX_CODE}
                  rows={14}
                  placeholder={t.codePh}
                  onChange={(e) => {
                    const code = e.target.value;
                    setDraft({ ...draft, code, lang: langTouched ? draft.lang : detectLang(code) });
                  }}
                  onKeyDown={(e) => {
                    if (e.key !== "Tab" || e.shiftKey) return;
                    e.preventDefault();
                    const el = e.currentTarget;
                    const a = el.selectionStart;
                    const b = el.selectionEnd;
                    const code = draft.code.slice(0, a) + "  " + draft.code.slice(b);
                    setDraft({ ...draft, code });
                    requestAnimationFrame(() => el.setSelectionRange(a + 2, a + 2));
                  }}
                  className="block w-full resize-y whitespace-pre rounded-xl border border-border bg-surface-card px-3 py-2 font-mono text-sm leading-6 text-text-primary shadow-xs placeholder:text-text-muted hover:border-border-hover focus:border-brand-primary focus:shadow-focus focus:outline-none"
                />
                <p className="mt-1 text-xs text-text-tertiary">{t.codeHint}</p>
              </div>
              <Input label={t.tags} value={tagText} placeholder={t.tagsPh} onChange={(e) => setTagText(e.target.value)} />
              <div>
                <label htmlFor="ss-notes" className="label">
                  {t.notes}
                </label>
                <textarea id="ss-notes" value={draft.notes} maxLength={5000} rows={3} onChange={(e) => setDraft({ ...draft, notes: e.target.value })} className="block w-full resize-y rounded-xl border border-border bg-surface-card px-3 py-2 text-sm text-text-primary shadow-xs hover:border-border-hover focus:border-brand-primary focus:shadow-focus focus:outline-none" />
              </div>
              <div className="flex flex-wrap gap-2">
                <Button type="submit" variant="primary" disabled={!draft.code.trim()}>
                  {t.save}
                </Button>
                <Button type="button" variant="ghost" onClick={() => setDraft(null)}>
                  {t.cancel}
                </Button>
                <span className="self-center text-xs text-text-tertiary">{t.saveKeys}</span>
              </div>
            </form>
          ) : sel ? (
            <>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="break-words text-lg font-semibold text-text-primary">{sel.title}</h3>
                  <div className="mt-1 flex flex-wrap gap-1.5">
                    <Badge size="xs">{langLabel(sel.lang)}</Badge>
                    {sel.tags.map((tg) => (
                      <button key={tg} type="button" onClick={() => toggleTag(tg)} className="rounded-full border border-border px-2 py-0.5 text-xs text-text-secondary hover:border-border-hover focus-visible:shadow-focus focus-visible:outline-none">
                        #{tg}
                      </button>
                    ))}
                    {sel.sample && (
                      <Badge size="xs" variant="warning">
                        {t.sample}
                      </Badge>
                    )}
                  </div>
                </div>
                <div className="flex flex-wrap gap-1">
                  <IconButton label={t.edit} size="sm" onClick={() => startEdit(sel)}>
                    <Pencil size={15} aria-hidden="true" />
                  </IconButton>
                  <IconButton label={t.duplicate} size="sm" onClick={() => {
                    const s = { ...sel, id: newSnippetId(), title: fmt(t.copyOf, { title: sel.title }), created: Date.now(), updated: Date.now(), used: 0, sample: undefined };
                    persist(s);
                    setSelId(s.id);
                  }}>
                    <Copy size={15} aria-hidden="true" />
                  </IconButton>
                  <IconButton label={sel.pinned ? t.unpin : t.pin} size="sm" active={sel.pinned} onClick={() => persist({ ...sel, pinned: !sel.pinned, updated: Date.now() })}>
                    {sel.pinned ? <PinOff size={15} aria-hidden="true" /> : <Pin size={15} aria-hidden="true" />}
                  </IconButton>
                  <IconButton label={t.delete} size="sm" variant="danger" onClick={() => remove(sel)}>
                    <Trash2 size={15} aria-hidden="true" />
                  </IconButton>
                </div>
              </div>

              {phs.length > 0 && (
                <div className="space-y-2 rounded-xl border border-border bg-surface-section p-3">
                  <p className="text-xs text-text-secondary">{t.fillHint}</p>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {phs.map((p) => (
                      <Input
                        key={p.name}
                        dir="ltr"
                        label={p.name}
                        placeholder={p.def}
                        value={vals[sel.id]?.[p.name] ?? ""}
                        onChange={(e) => setVals((v) => ({ ...v, [sel.id]: { ...v[sel.id], [p.name]: e.target.value } }))}
                        onKeyDown={(e) => e.key === "Enter" && copySel(sel)}
                      />
                    ))}
                  </div>
                </div>
              )}

              <div dir="ltr" className="flex max-h-[32rem] overflow-auto rounded-xl border border-border bg-surface-section font-mono text-sm leading-6">
                <div aria-hidden="true" className="sticky start-0 select-none border-e border-border bg-surface-section px-2 py-2 text-end text-text-muted">
                  {Array.from({ length: Math.min(lineCount, 5000) }, (_, i) => (
                    <div key={i}>{i + 1}</div>
                  ))}
                </div>
                <pre className="min-w-0 flex-1 px-3 py-2 text-text-primary">
                  <code>
                    {runs.map(([text, cls], i) =>
                      cls ? (
                        <span key={i} className={cls}>
                          {text}
                        </span>
                      ) : (
                        text
                      ),
                    )}
                  </code>
                </pre>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button variant="primary" className="gap-1.5" onClick={() => copySel(sel)}>
                  <Copy size={15} aria-hidden="true" />
                  {phs.length ? t.copyFilled : c.copy}
                </Button>
                {phs.length > 0 && <CopyButton text={sel.code} c={c} variant="ghost" label={t.copyRaw} />}
                <DownloadButton data={filled(sel)} filename={fileNameOf(sel)} c={c} />
                <span className="text-xs text-text-tertiary">{t.keysHint}</span>
              </div>
              {sel.notes && <p className="whitespace-pre-wrap break-words text-sm text-text-secondary">{sel.notes}</p>}
            </>
          ) : (
            loaded && <EmptyState compact title={t.pickOne} action={<Button size="sm" variant="secondary" onClick={() => startNew()}>{t.new}</Button>} />
          )}
        </section>
      </div>
    </div>
  );
}
