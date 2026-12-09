"use client";
// AI chat: a free open model that runs in this browser (no key, see _open-model), or the user's own key on
// 12 providers (hosted + Ollama / LM Studio / any OpenAI-compatible server),
// streaming, Markdown with code cards, encrypted local history, system prompts, model list with price hints.
// Research and spec: memory/discovery/tool-research/ai-chat.md. Keys: src/lib/key-vault.ts (vaultFetch only).
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Copy, Download, Pencil, Plus, RefreshCw, Search, Send, Square, Trash2 } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Slider } from "@/components/ui/Slider";
import { Textarea } from "@/components/ui/Textarea";
import { PROVIDERS } from "@/lib/key-vault";
import { cn } from "@/lib/utils";
import { ChipGroup, copyText, Disclosure, download, fmt, MoreOptions, type ToolProps, useUrlState } from "./kit";
import { chat, CHAT_PROVIDERS, DEFAULT_MODELS, isLocal, isReasoning, listModels, loadPrices, priceOf, trimHistory, type ChatMsg, type ChatProvider, type Price } from "./_tk-byok/llm";
import { Markdown } from "./_tk-byok/Markdown";
import { getSaveMode, listItems, newId, putItem, removeItem, clearItems, setSaveMode, type SaveMode } from "./_tk-byok/store";
import { byokErrorText, KeyGate, useKeyReady } from "./_tk-byok/ui";
import { LocalSetup } from "./_tk-byok/LocalSetup";
import { chooseModel, generate as openGenerate, initOpenModel, useOpenModel } from "./_open-model/client";
import { errText as openErrText, OpenModelPanel } from "./_open-model/OpenModelPanel";
import { modelById, OPEN_MODELS, type OpenModelId } from "./_open-model/models";

/** "browser" = the free open model running on this device; the others are key-based providers. */
type Prov = ChatProvider | "browser";
const PROVS: Prov[] = ["browser", ...CHAT_PROVIDERS];
const keyProv = (p: Prov): ChatProvider => (p === "browser" ? "openai" : p);

type Msg = ChatMsg & { model?: string; usage?: { input?: number; output?: number }; citations?: string[] };
type Conv = { id: string; title: string; system: string; provider: Prov; model: string; messages: Msg[]; updated: number };
const COLL = "ai-chat";
const HANDOFF = "nifkit:chat:handoff";
const SYSTEM_PRESETS = ["sysHelpful", "sysCode", "sysTranslate", "sysSimple", "sysEditor"] as const;

const usd = (n: number) => (n === 0 ? "$0" : n < 0.01 ? "<$0.01" : `$${n.toFixed(n < 1 ? 3 : 2)}`);
const per1m = (p: Price) => `$${+p.in.toFixed(3)} / $${+p.out.toFixed(3)}`;

function toMarkdown(cv: Conv, t: Record<string, string>): string {
  const head = `# ${cv.title}\n\n${cv.provider === "browser" ? (modelById(cv.model)?.name ?? cv.model) : (PROVIDERS[cv.provider]?.name ?? cv.provider)} · ${cv.model} · ${new Date(cv.updated).toISOString().slice(0, 16).replace("T", " ")}\n`;
  const sys = cv.system ? `\n> ${t.system}: ${cv.system.replace(/\n/g, "\n> ")}\n` : "";
  return head + sys + cv.messages.map((m) => `\n## ${m.role === "user" ? t.you : t.assistant}\n\n${m.content}\n`).join("");
}

export default function AiChat({ t, c }: ToolProps) {
  const [provider, setProvider] = useState<Prov>("browser");
  const om = useOpenModel();
  useEffect(initOpenModel, []);
  const [model, setModelState] = useState<string>("");
  const browser = provider === "browser";
  // In browser mode the model is the open model chosen in the panel (shared with the other AI tools).
  const shownModel = browser ? om.model : model;
  const setModel = useCallback((m: string) => (provider === "browser" ? modelById(m) && chooseModel(m as OpenModelId) : setModelState(m)), [provider]);
  useUrlState({
    p: { value: provider, set: (v) => (PROVS as readonly string[]).includes(v) && setProvider(v as Prov), default: "browser" },
    m: { value: browser ? "" : model, set: setModelState, default: browser ? "" : DEFAULT_MODELS[provider as ChatProvider], maxLen: 120 },
  });
  const keyState = useKeyReady(keyProv(provider));
  const omReady = om.saved.includes(om.model) || om.phase === "ready";
  const key = browser ? { ...keyState, ready: omReady } : keyState;

  // conversations
  const [convs, setConvs] = useState<Conv[]>([]);
  const [lockedCount, setLockedCount] = useState(0);
  const [cur, setCur] = useState<Conv>(() => ({ id: newId(), title: "", system: "", provider: "browser", model: "", messages: [], updated: 0 }));
  const [saveMode, setSaveModeState] = useState<SaveMode>("device");
  const [q, setQ] = useState("");
  const reload = useCallback(async () => {
    const { items, locked } = await listItems<Conv>(COLL);
    setConvs(items);
    setLockedCount(locked);
  }, []);
  useEffect(() => {
    setSaveModeState(getSaveMode(COLL));
    reload();
    // System prompt handed over by the prompt library (read once, then removed).
    try {
      const h = localStorage.getItem(HANDOFF);
      if (h) {
        localStorage.removeItem(HANDOFF);
        const j = JSON.parse(h) as { system?: string; prompt?: string };
        if (j.system) setCur((x) => ({ ...x, system: j.system!.slice(0, 20000) }));
        if (j.prompt) setDraft(j.prompt.slice(0, 20000));
      }
    } catch {}
    const onVault = () => reload();
    window.addEventListener("nifkit:vault", onVault);
    return () => window.removeEventListener("nifkit:vault", onVault);
  }, [reload]);

  // models + price hints
  const [models, setModels] = useState<Record<string, string[]>>({});
  const [prices, setPrices] = useState<Map<string, Price>>(new Map());
  useEffect(() => {
    if (!key.ready || provider === "browser") return;
    const ac = new AbortController();
    if (!models[provider])
      listModels(provider, provider, ac.signal)
        .then((list) => {
          setModels((m) => ({ ...m, [provider]: list }));
          if (list.length && (!model || (isLocal(provider) && !list.includes(model)))) setModel(list[0]);
        })
        .catch(() => {});
    loadPrices().then(setPrices);
    return () => ac.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [provider, key.ready]);
  const modelOptions = useMemo(() => {
    if (provider === "browser") return OPEN_MODELS.map((m) => ({ value: m.id, label: m.name, description: m.licence }));
    const list = models[provider] ?? [];
    const all = [...new Set([model, DEFAULT_MODELS[provider], ...list].filter(Boolean))];
    return all.map((m) => {
      const p = priceOf(prices, provider, m);
      return { value: m, label: m, description: p ? (isLocal(provider) ? t.free : fmt(t.priceHint, { price: per1m(p) })) : undefined };
    });
  }, [models, provider, model, prices, t]);
  const price = provider === "browser" ? null : priceOf(prices, provider, model);

  // composer + run
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [temp, setTemp] = useState(0.7);
  const [maxTok, setMaxTok] = useState(0);
  const [ctxN, setCtxN] = useState(20);
  const abort = useRef<AbortController | null>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const end = useRef<HTMLDivElement>(null);

  const persist = useCallback(
    async (cv: Conv) => {
      if (!cv.messages.length) return;
      try {
        await putItem(COLL, cv);
      } catch {}
      reload();
    },
    [reload],
  );

  async function send(text: string, base: Msg[] = cur.messages) {
    const content = text.trim();
    if (!content || busy) return;
    setErr(null);
    const msgs: Msg[] = [...base, { role: "user", content }];
    const model = shownModel;
    const cv: Conv = { ...cur, title: cur.title || content.replace(/\s+/g, " ").slice(0, 60), provider, model, messages: [...msgs, { role: "assistant", content: "", model }], updated: Date.now() };
    setCur(cv);
    setDraft("");
    setBusy(true);
    const ac = new AbortController();
    abort.current = ac;
    let partial = "";
    try {
      const onText = (s: string) => {
        partial = s;
        setCur((x) => (x.id === cv.id ? { ...x, messages: [...msgs, { role: "assistant", content: s, model }] } : x));
      };
      const res =
        provider === "browser"
          ? {
              text: await openGenerate({
                messages: [...(cur.system ? [{ role: "system" as const, content: cur.system }] : []), ...trimHistory(msgs.map(({ role, content }) => ({ role, content })), ctxN)],
                temperature: temp,
                maxNew: maxTok || 1024,
                signal: ac.signal,
                onText,
              }),
              usage: undefined,
              citations: undefined,
            }
          : await chat({
        provider,
        model,
        system: cur.system || undefined,
        messages: trimHistory(msgs.map(({ role, content }) => ({ role, content })), ctxN),
        temperature: isReasoning(provider, model) ? undefined : temp,
        maxTokens: maxTok || undefined,
        signal: ac.signal,
        onText: (s) => {
          partial = s;
          setCur((x) => (x.id === cv.id ? { ...x, messages: [...msgs, { role: "assistant", content: s, model }] } : x));
        },
      });
      const done: Conv = { ...cv, messages: [...msgs, { role: "assistant", content: res.text, model, usage: res.usage, citations: res.citations }], updated: Date.now() };
      setCur((x) => (x.id === cv.id ? done : x));
      persist(done);
    } catch (e) {
      const ek = (e as { kind?: string; name?: string })?.kind;
      const m =
        provider === "browser"
          ? (e as { name?: string })?.name === "AbortError" || ac.signal.aborted
            ? null
            : openErrText(ek, c, undefined, (e as Error)?.message ?? "")
          : byokErrorText(e, c, provider, { model: t.errModel, tooLong: t.errTooLong, blocked: t.errBlocked });
      const kept: Conv = { ...cv, messages: partial ? [...msgs, { role: "assistant", content: partial, model }] : msgs, updated: Date.now() };
      setCur((x) => (x.id === cv.id ? kept : x));
      if (partial) persist(kept);
      if (m) {
        setErr(m);
        if (!partial) setDraft(content);
      }
    } finally {
      setBusy(false);
      abort.current = null;
    }
  }
  const stop = () => abort.current?.abort();

  useEffect(() => {
    end.current?.scrollIntoView({ block: "nearest" });
  }, [cur.messages.length, busy]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && abort.current) stop();
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k" && document.activeElement?.closest("[data-ai-chat]")) {
        e.preventDefault();
        newChat();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function newChat() {
    stop();
    setCur((x) => ({ id: newId(), title: "", system: x.system, provider, model, messages: [], updated: 0 }));
    setErr(null);
    setDraft("");
    box.current?.focus();
  }
  function openConv(cv: Conv) {
    stop();
    setCur(cv);
    if ((PROVS as readonly string[]).includes(cv.provider)) setProvider(cv.provider);
    if (cv.model) cv.provider === "browser" ? modelById(cv.model) && chooseModel(cv.model as OpenModelId) : setModelState(cv.model);
    setErr(null);
  }
  const lastUser = [...cur.messages].reverse().findIndex((m) => m.role === "user");
  const lastUserIdx = lastUser < 0 ? -1 : cur.messages.length - 1 - lastUser;
  function regenerate() {
    if (lastUserIdx < 0) return;
    send(cur.messages[lastUserIdx].content, cur.messages.slice(0, lastUserIdx));
  }
  function editLast() {
    if (lastUserIdx < 0 || busy) return;
    setDraft(cur.messages[lastUserIdx].content);
    setCur((x) => ({ ...x, messages: x.messages.slice(0, lastUserIdx) }));
    box.current?.focus();
  }

  const totals = cur.messages.reduce((a, m) => ({ i: a.i + (m.usage?.input ?? 0), o: a.o + (m.usage?.output ?? 0) }), { i: 0, o: 0 });
  const cost = price && (totals.i || totals.o) ? (totals.i * price.in + totals.o * price.out) / 1e6 : null;
  const shown = q.trim() ? convs.filter((x) => (x.title + " " + x.messages.map((m) => m.content).join(" ")).toLowerCase().includes(q.trim().toLowerCase())) : convs;
  const fileBase = (cur.title || "chat").replace(/[^\p{L}\p{N}]+/gu, "-").slice(0, 40) || "chat";

  return (
    <div className="space-y-4" data-ai-chat="">
      <div className="flex flex-wrap items-end gap-3">
        <Select
          size="sm"
          label={t.provider}
          value={provider}
          onChange={(v) => {
            setProvider(v as Prov);
            if (v !== "browser") setModelState(DEFAULT_MODELS[v as ChatProvider]);
          }}
          options={PROVS.map((p) => (p === "browser" ? { value: p, label: c.omEngine, description: c.omEngineShort } : { value: p, label: PROVIDERS[p].name, description: isLocal(p) ? t.localHint : undefined }))}
          containerClassName="w-48"
          searchable={false}
        />
        {!browser && <Select size="sm" label={t.model} value={model} onChange={setModel} options={modelOptions} containerClassName="w-72 max-w-full" placeholder={t.modelPick} />}
        {price && !isLocal(provider) && <p className="pb-2 text-xs text-text-tertiary">{fmt(t.priceHint, { price: per1m(price) })}</p>}
      </div>

      {provider === "browser" ? (
        <OpenModelPanel c={c} />
      ) : (
        <>
          <KeyGate c={c} providers={[provider]} value={provider}>
            {(isLocal(provider) || provider === "custom") && <LocalSetup provider={provider} t={t} c={c} />}
          </KeyGate>
          {isLocal(provider) && key.ready && !models[provider]?.length && <LocalSetup provider={provider} t={t} c={c} compact />}
        </>
      )}

      <div className="grid gap-4 lg:grid-cols-[15rem_minmax(0,1fr)]">
        <aside className="order-2 space-y-2 lg:order-1">
          <Button type="button" variant="secondary" size="sm" className="w-full gap-1.5" onClick={newChat}>
            <Plus size={15} aria-hidden="true" />
            {t.newChat}
          </Button>
          <Disclosure summary={fmt(t.history, { n: convs.length })} defaultOpen variant="plain" bodyClassName="space-y-2">
            {convs.length > 4 && (
              <div className="relative">
                <Search size={14} aria-hidden="true" className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-text-tertiary" />
                <Input aria-label={t.searchChats} placeholder={t.searchChats} value={q} onChange={(e) => setQ(e.target.value)} className="ps-8" />
              </div>
            )}
            {lockedCount > 0 && <p className="text-xs text-text-tertiary">{fmt(t.lockedChats, { n: lockedCount })}</p>}
            <ul className="max-h-[28rem] space-y-0.5 overflow-auto">
              {shown.map((cv) => (
                <li key={cv.id} className="group flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => openConv(cv)}
                    className={cn("min-w-0 flex-1 truncate rounded-lg px-2 py-1.5 text-start text-[13px] hover:bg-surface-section", cv.id === cur.id ? "bg-surface-section font-medium text-text-primary" : "text-text-secondary")}
                    dir="auto"
                    title={cv.title}
                  >
                    {cv.title || t.untitled}
                  </button>
                  <IconButton
                    size="sm"
                    label={fmt(t.deleteChat, { title: cv.title })}
                    onClick={async () => {
                      await removeItem(COLL, cv.id);
                      if (cv.id === cur.id) newChat();
                      reload();
                    }}
                    className="opacity-60 group-hover:opacity-100"
                  >
                    <Trash2 size={13} aria-hidden="true" />
                  </IconButton>
                </li>
              ))}
            </ul>
            {!convs.length && <p className="text-xs text-text-tertiary">{t.noChats}</p>}
            <div className="space-y-1.5 border-t border-border pt-2">
              <ChipGroup
                label={t.keepChats}
                showLabel
                size="sm"
                value={saveMode}
                onChange={async (m) => {
                  try {
                    await setSaveMode(COLL, m);
                    setSaveModeState(m);
                    reload();
                    setErr(null);
                  } catch (e) {
                    setErr(byokErrorText(e, c, keyProv(provider)));
                  }
                }}
                options={[
                  { value: "off", label: t.keepOff },
                  { value: "device", label: t.keepDevice },
                  { value: "passphrase", label: t.keepPass },
                ]}
              />
              <p className="text-xs text-text-tertiary">{saveMode === "off" ? t.keepOffHint : saveMode === "passphrase" ? t.keepPassHint : t.keepDeviceHint}</p>
              {convs.length > 0 && (
                <Button type="button" size="sm" variant="ghost" className="gap-1.5" onClick={async () => (await clearItems(COLL), newChat(), reload())}>
                  <Trash2 size={13} aria-hidden="true" />
                  {t.deleteAll}
                </Button>
              )}
            </div>
          </Disclosure>
        </aside>

        <section className="order-1 min-w-0 space-y-3 lg:order-2" aria-label={t.thread}>
          <Disclosure summary={cur.system ? fmt(t.systemSet, { text: cur.system.slice(0, 60) }) : t.systemAdd} variant="card" bodyClassName="space-y-2">
            <ChipGroup
              label={t.systemPresets}
              size="sm"
              onPick={(k: string) => setCur((x) => ({ ...x, system: t[k] }))}
              options={SYSTEM_PRESETS.map((k) => ({ value: k, label: t[k + "Name"] }))}
            />
            <Textarea aria-label={t.system} rows={3} dir="auto" value={cur.system} onChange={(e) => setCur((x) => ({ ...x, system: e.target.value }))} placeholder={t.systemPh} />
          </Disclosure>

          <div className="min-h-48 space-y-4 rounded-2xl border border-border bg-surface-card p-3 sm:p-4" aria-live="polite" aria-busy={busy}>
            {!cur.messages.length && (
              <div className="space-y-3 py-6 text-center">
                <p className="text-sm text-text-secondary">{browser ? (key.ready ? t.emptyOpen : t.emptyOpenNoModel) : key.ready ? t.empty : t.emptyNoKey}</p>
                <div className="flex justify-center">
                  <ChipGroup label={t.suggestions} size="sm" onPick={(k: string) => setDraft(t[k])} options={["sug1", "sug2", "sug3"].map((k) => ({ value: k, label: t[k] }))} />
                </div>
              </div>
            )}
            {cur.messages.map((m, i) => (
              <div key={i} className={cn("flex", m.role === "user" ? "justify-end" : "justify-start")}>
                {m.role === "user" ? (
                  <div className="max-w-[85%] whitespace-pre-wrap break-words rounded-2xl rounded-ee-md bg-brand-primary-light px-3.5 py-2 text-[15px] text-text-primary" dir="auto">
                    {m.content}
                  </div>
                ) : (
                  <div className="w-full min-w-0">
                    {m.content ? <Markdown text={m.content} c={c} /> : <span className="inline-block h-4 w-2 animate-pulse rounded-sm bg-text-tertiary" aria-label={t.thinking} />}
                    {m.citations?.length ? (
                      <ol className="mt-2 list-decimal space-y-0.5 ps-5 text-xs text-text-tertiary">
                        {m.citations.map((u) => (
                          <li key={u}>
                            <a href={u} target="_blank" rel="noopener noreferrer nofollow" dir="ltr" className="break-all text-brand-primary hover:underline">
                              {u}
                            </a>
                          </li>
                        ))}
                      </ol>
                    ) : null}
                    {m.content && !(busy && i === cur.messages.length - 1) && (
                      <div className="mt-1 flex flex-wrap items-center gap-1 text-xs text-text-tertiary">
                        <IconButton size="sm" label={c.copy} onClick={() => copyText(m.content)}>
                          <Copy size={13} aria-hidden="true" />
                        </IconButton>
                        {i === cur.messages.length - 1 && (
                          <IconButton size="sm" label={t.regenerate} onClick={regenerate}>
                            <RefreshCw size={13} aria-hidden="true" />
                          </IconButton>
                        )}
                        <span dir="ltr">{m.model}</span>
                        {m.usage?.output != null && <span dir="ltr">· {fmt(t.tokens, { i: m.usage.input ?? 0, o: m.usage.output })}</span>}
                      </div>
                    )}
                  </div>
                )}
              </div>
            ))}
            <div ref={end} />
          </div>

          {err && (
            <p role="alert" className="text-sm text-semantic-error">
              {err}
            </p>
          )}

          <form
            className="sticky bottom-2 z-10 rounded-2xl border border-border bg-surface-card p-2 shadow-card"
            onSubmit={(e) => {
              e.preventDefault();
              send(draft);
            }}
          >
            <Textarea
              ref={box}
              aria-label={t.message}
              rows={2}
              dir="auto"
              value={draft}
              placeholder={key.ready ? t.messagePh : browser ? t.messagePhNoModel : t.messagePhNoKey}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  send(draft);
                } else if (e.key === "ArrowUp" && !draft) {
                  e.preventDefault();
                  editLast();
                }
              }}
              className="max-h-64 resize-none border-0 shadow-none focus:shadow-none"
            />
            <div className="flex flex-wrap items-center justify-between gap-2 px-1 pt-1">
              <p className="text-xs text-text-tertiary">{t.keysHint}</p>
              <div className="flex items-center gap-1.5">
                {lastUserIdx >= 0 && !busy && (
                  <IconButton size="sm" label={t.editLast} onClick={editLast}>
                    <Pencil size={14} aria-hidden="true" />
                  </IconButton>
                )}
                {busy ? (
                  <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={stop}>
                    <Square size={13} aria-hidden="true" />
                    {t.stop}
                  </Button>
                ) : (
                  <Button type="submit" size="sm" variant="primary" className="gap-1.5" disabled={!draft.trim() || !key.ready || !shownModel}>
                    <Send size={14} aria-hidden="true" />
                    {t.send}
                  </Button>
                )}
              </div>
            </div>
          </form>

          <div className="flex flex-wrap items-center gap-2">
            {cur.messages.length > 0 && (
              <>
                <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={() => download(toMarkdown(cur, t), `${fileBase}.md`, "text/markdown;charset=utf-8")}>
                  <Download size={14} aria-hidden="true" />
                  {t.exportMd}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => download(JSON.stringify({ title: cur.title, provider: cur.provider, model: cur.model, system: cur.system, messages: cur.messages, exported: new Date().toISOString() }, null, 2), `${fileBase}.json`, "application/json")}
                >
                  {t.exportJson}
                </Button>
                <Button type="button" size="sm" variant="ghost" onClick={() => copyText(toMarkdown(cur, t))}>
                  {t.copyChat}
                </Button>
              </>
            )}
            {(totals.i > 0 || totals.o > 0) && (
              <p className="text-xs text-text-tertiary" dir="auto">
                {fmt(t.chatTokens, { i: totals.i, o: totals.o })}
                {cost != null && ` · ${fmt(t.chatCost, { cost: usd(cost) })}`}
              </p>
            )}
          </div>

          <MoreOptions c={c}>
            <div className="grid gap-4 sm:grid-cols-2">
              {(provider === "browser" || !isReasoning(provider, model)) && <Slider label={t.temperature} min={0} max={2} step={0.1} value={temp} onChange={setTemp} showValue formatValue={(v: number) => v.toFixed(1)} />}
              <Slider label={t.context} min={2} max={60} step={2} value={ctxN} onChange={setCtxN} showValue formatValue={(v: number) => fmt(t.contextN, { n: v })} />
              <NumberField label={t.maxTokens} min={0} max={200000} step={256} value={maxTok || null} allowEmpty placeholder={t.maxTokensAuto} onChange={(v) => setMaxTok(v ?? 0)} />
              <Input label={t.customModel} dir="ltr" spellCheck={false} value={model} onChange={(e) => setModel(e.target.value.trim())} />
            </div>
            <p className="mt-2 text-xs text-text-tertiary">{t.privacy}</p>
          </MoreOptions>
        </section>
      </div>
    </div>
  );
}
