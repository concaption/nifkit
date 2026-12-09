"use client";
// AI chat: a free open model that runs in this browser (no key, see _open-model), or the user's own key on
// 12 providers (hosted + Ollama / LM Studio / any OpenAI-compatible server).
// Layout (2026-12-09 redesign): one app-style card. Chats sidebar (grouped by date, search, rename, delete),
// a top bar with the model switcher, export menu and settings, a centred thread with message actions
// (copy, edit and resend any message, regenerate), a scroll-to-latest button, and an auto-growing composer
// with text-file attachments. Settings (system prompt, sampling, context, storage, shortcuts) sit in a side panel.
// Research and spec: memory/discovery/tool-research/ai-chat.md. Keys: src/lib/key-vault.ts (vaultFetch only).
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import Modal from "@/components/Modal";
import {
  ArrowDown,
  ArrowUp,
  Check,
  ChevronDown,
  Code,
  Copy,
  Cpu,
  Download,
  FileText,
  KeyRound,
  Keyboard,
  Languages,
  Lightbulb,
  PanelLeft,
  Pin,
  PinOff,
  Paperclip,
  Pencil,
  PenLine,
  RefreshCw,
  Search,
  Server,
  SlidersHorizontal,
  Sparkles,
  Square,
  SquarePen,
  Trash2,
  Volume2,
  X,
  AnthropicLogo,
  DeepseekLogo,
  GeminiLogo,
  GroqLogo,
  LmstudioLogo,
  MistralLogo,
  OllamaLogo,
  OpenaiLogo,
  OpenrouterLogo,
  PerplexityLogo,
  XaiLogo,
} from "@/components/icons";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { Kbd } from "@/components/ui/Kbd";
import { NumberField } from "@/components/ui/NumberField";
import { PickerPopover } from "@/components/ui/PickerPopover";
import { Select } from "@/components/ui/Select";
import { Slider } from "@/components/ui/Slider";
import { Textarea } from "@/components/ui/Textarea";
import { PROVIDERS } from "@/lib/key-vault";
import { cn } from "@/lib/utils";
import { ChipGroup, copyText, download, fmt, formatBytes, ProgressBar, type ToolProps, useUrlState } from "./kit";
import { chat, CHAT_PROVIDERS, DEFAULT_MODELS, isLocal, isReasoning, listModels, loadPrices, priceOf, trimHistory, type ChatMsg, type ChatProvider, type Price } from "./_tk-byok/llm";
import { Markdown } from "./_tk-byok/Markdown";
import { getSaveMode, listItems, newId, putItem, removeItem, clearItems, setSaveMode, type SaveMode } from "./_tk-byok/store";
import { byokErrorText, KeyGate, useKeyReady } from "./_tk-byok/ui";
import { LocalSetup } from "./_tk-byok/LocalSetup";
import { useVault } from "./kit-vault";
import { chooseModel, generate as openGenerate, initOpenModel, listedModels, pause as pauseOpen, prepare, runnable, target, useOpenModel } from "./_open-model/client";
import { errText as openErrText, OpenModelPanel } from "./_open-model/OpenModelPanel";
import { modelById, type OpenModelId } from "./_open-model/models";

/** "browser" = the free open model running on this device; the others are key-based providers. */
type Prov = ChatProvider | "browser";
const PROVS: Prov[] = ["browser", ...CHAT_PROVIDERS];
const keyProv = (p: Prov): ChatProvider => (p === "browser" ? "openai" : p);
/** Each engine's mark (company logos take the text colour; the open model and custom servers use our icons). */
const PROV_ICON: Record<Prov, typeof Cpu> = {
  browser: Cpu,
  openai: OpenaiLogo,
  anthropic: AnthropicLogo,
  gemini: GeminiLogo,
  groq: GroqLogo,
  mistral: MistralLogo,
  deepseek: DeepseekLogo,
  xai: XaiLogo,
  perplexity: PerplexityLogo,
  openrouter: OpenrouterLogo,
  ollama: OllamaLogo,
  lmstudio: LmstudioLogo,
  custom: Server,
};
const ProvIcon = ({ p, size = 15, className }: { p: Prov; size?: number; className?: string }) => {
  const I = PROV_ICON[p] ?? Sparkles;
  return <I size={size} aria-hidden="true" className={className} />;
};

type Attach = { name: string; size: number; text: string };
type Msg = ChatMsg & {
  model?: string;
  usage?: { input?: number; output?: number };
  citations?: string[];
  ms?: number;
  text?: string;
  files?: Attach[];
  /** A reasoning model's thinking (shown collapsed, never sent back to the model) and how long it took. */
  think?: string;
  thinkMs?: number;
};
type Conv = { id: string; title: string; system: string; provider: Prov; model: string; messages: Msg[]; updated: number; pinned?: boolean };
const COLL = "ai-chat";
const HANDOFF = "nifkit:chat:handoff";
const SYSTEM_PRESETS = ["sysHelpful", "sysCode", "sysTranslate", "sysSimple", "sysEditor"] as const;
const SUGGESTIONS = [
  { k: "sug1", icon: Lightbulb },
  { k: "sug2", icon: Code },
  { k: "sug3", icon: PenLine },
  { k: "sug4", icon: Languages },
] as const;
const MAX_FILE = 200_000;
const MAX_FILES = 5;
const TEXT_EXT = /\.(txt|md|markdown|csv|tsv|json|jsonl|xml|html?|css|scss|js|mjs|cjs|jsx|ts|tsx|py|rb|go|rs|java|kt|swift|c|h|cpp|hpp|cs|php|sh|bash|zsh|ps1|sql|ya?ml|toml|ini|env|log|srt|vtt|tex|r|lua|dart|vue|svelte)$/i;

const usd = (n: number) => (n === 0 ? "$0" : n < 0.01 ? "<$0.01" : `$${n.toFixed(n < 1 ? 3 : 2)}`);
const per1m = (p: Price) => `$${+p.in.toFixed(3)} / $${+p.out.toFixed(3)}`;
const shownText = (m: Msg) => m.text ?? m.content;
const compose = (text: string, files: Attach[]) => [text, ...files.map((f) => `\n\n--- ${f.name} ---\n${f.text}`)].join("").trim();

function toMarkdown(cv: Conv, t: Record<string, string>): string {
  const head = `# ${cv.title}\n\n${cv.provider === "browser" ? (modelById(cv.model)?.name ?? cv.model) : (PROVIDERS[cv.provider]?.name ?? cv.provider)} · ${cv.model} · ${new Date(cv.updated).toISOString().slice(0, 16).replace("T", " ")}\n`;
  const sys = cv.system ? `\n> ${t.system}: ${cv.system.replace(/\n/g, "\n> ")}\n` : "";
  return head + sys + cv.messages.map((m) => `\n## ${m.role === "user" ? t.you : t.assistant}\n\n${m.content}\n`).join("");
}

/** Today / Yesterday / Previous 7 days / Older, by the chat's last update. */
function groupOf(ts: number): "today" | "yesterday" | "week" | "older" {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  const day = 86_400_000;
  if (ts >= d.getTime()) return "today";
  if (ts >= d.getTime() - day) return "yesterday";
  if (ts >= d.getTime() - 7 * day) return "week";
  return "older";
}

function CopyBtn({ text, label, done }: { text: string; label: string; done: string }) {
  const [ok, setOk] = useState(false);
  useEffect(() => {
    if (!ok) return;
    const id = setTimeout(() => setOk(false), 1500);
    return () => clearTimeout(id);
  }, [ok]);
  return (
    <IconButton size="sm" label={ok ? done : label} onClick={() => (copyText(text), setOk(true))}>
      {ok ? <Check size={14} aria-hidden="true" className="text-semantic-success" /> : <Copy size={14} aria-hidden="true" />}
    </IconButton>
  );
}

function Dots({ label }: { label: string }) {
  return (
    <span className="inline-flex items-center gap-1 py-2" role="status" aria-label={label}>
      {[0, 150, 300].map((d) => (
        <span key={d} className="size-1.5 animate-bounce rounded-full bg-text-tertiary motion-reduce:animate-none" style={{ animationDelay: `${d}ms` }} />
      ))}
    </span>
  );
}

/**
 * A reasoning model's thinking, apart from the answer. While it thinks, the section is open and follows the text with
 * a running timer; once the answer starts it folds to one line ("Thought for 12 s") that opens on click.
 */
function ThinkBlock({ text, ms, live, t }: { text: string; ms?: number; live: boolean; t: Record<string, string> }) {
  const [open, setOpen] = useState<boolean | null>(null);
  const [now, setNow] = useState(() => performance.now());
  const start = useRef(performance.now());
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!live) return;
    const id = setInterval(() => setNow(performance.now()), 500);
    return () => clearInterval(id);
  }, [live]);
  useLayoutEffect(() => {
    if (live && box.current) box.current.scrollTop = box.current.scrollHeight;
  }, [text, live]);
  const shown = open ?? live;
  const secs = Math.max(1, Math.round((ms ?? now - start.current) / 1000));
  return (
    <div className="mb-2">
      <button
        type="button"
        onClick={() => setOpen(!shown)}
        aria-expanded={shown}
        className="inline-flex items-center gap-1.5 rounded-md py-1 text-xs font-medium text-text-secondary hover:text-text-primary focus-visible:outline-2 focus-visible:outline-brand-primary"
      >
        <Lightbulb size={14} aria-hidden="true" className={cn(live && "animate-pulse motion-reduce:animate-none")} />
        <span className="tabular-nums" aria-live={live ? "off" : "polite"}>
          {fmt(live ? t.thinkingLive : t.thoughtFor, { s: secs })}
        </span>
        <ChevronDown size={14} aria-hidden="true" className={cn("transition-transform motion-reduce:transition-none", shown ? "rotate-180" : "")} />
      </button>
      {shown && text && (
        <div
          ref={box}
          className="mt-1 max-h-64 overflow-y-auto whitespace-pre-wrap break-words border-s-2 border-border ps-3 text-[13px] leading-5 text-text-tertiary"
          dir="auto"
        >
          {text}
        </div>
      )}
    </div>
  );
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
  const modelName = browser ? (modelById(om.model)?.name ?? om.model) : model || t.modelPick;
  const provName = browser ? c.omEngine : PROVIDERS[provider]?.name;

  // The free model: one click downloads it, and a message sent before it is ready waits for it.
  const omMeta = modelById(om.model);
  const dlSize = om.hw && omMeta ? formatBytes(target(omMeta, om.hw).mb * 1048576) : "";
  const canRunHere = !!om.hw && !!omMeta && runnable(omMeta, om.hw);
  const omBusy = om.phase === "downloading" || om.phase === "loading" || om.phase === "warmup";
  const needDownload = browser && !omReady && !omBusy && om.phase !== "checking" && canRunHere;
  const startDownload = () => prepare().catch(() => {});
  const [pending, setPending] = useState<{ text: string; files: Attach[] } | null>(null);

  // panels
  const [sideOpen, setSideOpen] = useState(true);
  const [setupOpen, setSetupOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [keysOpen, setKeysOpen] = useState(false);
  const [confirmAll, setConfirmAll] = useState(false);
  const vault = useVault();
  const exportBtn = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    // Narrow screens start with the chats list closed; it opens as an overlay.
    if (window.matchMedia("(max-width: 1023px)").matches) setSideOpen(false);
  }, []);
  const narrow = () => window.matchMedia("(max-width: 1023px)").matches;

  // conversations
  const [convs, setConvs] = useState<Conv[]>([]);
  const [lockedCount, setLockedCount] = useState(0);
  const [cur, setCur] = useState<Conv>(() => ({ id: newId(), title: "", system: "", provider: "browser", model: "", messages: [], updated: 0 }));
  const [saveMode, setSaveModeState] = useState<SaveMode>("device");
  const [q, setQ] = useState("");
  const [renaming, setRenaming] = useState<string | null>(null);
  const [renameText, setRenameText] = useState("");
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
    if (provider === "browser")
      return listedModels(om.hw).map((m) => {
        const no = !!om.hw && !runnable(m, om.hw);
        return { value: m.id, label: m.name, description: no ? (m.desktopOnly && om.hw?.webgpu ? c.omDesktop : t.needsGpu) : m.licence, disabled: no };
      });
    const list = models[provider] ?? [];
    const all = [...new Set([model, DEFAULT_MODELS[provider], ...list].filter(Boolean))];
    return all.map((m) => {
      const p = priceOf(prices, provider, m);
      return { value: m, label: m, description: p ? (isLocal(provider) ? t.free : fmt(t.priceHint, { price: per1m(p) })) : undefined };
    });
  }, [models, provider, model, prices, t, c, om.hw]);
  const price = provider === "browser" ? null : priceOf(prices, provider, model);

  // composer + run
  const [draft, setDraft] = useState("");
  const [files, setFiles] = useState<Attach[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [temp, setTemp] = useState(0.7);
  const [maxTok, setMaxTok] = useState(0);
  const [ctxN, setCtxN] = useState(20);
  const [editing, setEditing] = useState<number | null>(null);
  const [editText, setEditText] = useState("");
  const abort = useRef<AbortController | null>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  const lastTop = useRef(0);
  const [atBottom, setAtBottom] = useState(true);
  const [fileErr, setFileErr] = useState<string | null>(null);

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

  async function send(text: string, base: Msg[] = cur.messages, attach: Attach[] = files) {
    const typed = text.trim();
    if ((!typed && !attach.length) || busy) return;
    if (browser && !omReady && canRunHere) {
      // Queue it: start (or keep) the download and send once the model is loaded.
      if (!omBusy) startDownload();
      setPending({ text: typed, files: attach });
      setDraft("");
      setFiles([]);
      return;
    }
    if (!key.ready || !shownModel) {
      setSetupOpen(true);
      return;
    }
    setErr(null);
    setFileErr(null);
    const content = compose(typed, attach);
    const user: Msg = attach.length ? { role: "user", content, text: typed, files: attach } : { role: "user", content };
    const msgs: Msg[] = [...base, user];
    const model = shownModel;
    const title = cur.title || (typed || attach[0]?.name || "").replace(/\s+/g, " ").slice(0, 60);
    const cv: Conv = { ...cur, title, provider, model, messages: [...msgs, { role: "assistant", content: "", model }], updated: Date.now() };
    setCur(cv);
    setDraft("");
    setFiles([]);
    setEditing(null);
    setBusy(true);
    stick.current = true;
    const ac = new AbortController();
    abort.current = ac;
    let partial = "";
    let think: string | undefined;
    let thinkMs: number | undefined;
    const t0 = performance.now();
    const reply = (content: string, extra: Partial<Msg> = {}): Msg => ({ role: "assistant", content, model, ...(think != null ? { think, thinkMs } : {}), ...extra });
    const paint = () => setCur((x) => (x.id === cv.id ? { ...x, messages: [...msgs, reply(partial)] } : x));
    const onText = (s: string) => {
      partial = s;
      paint();
    };
    const onThink = (s: string, done: boolean) => {
      think = s;
      if (done && thinkMs == null) thinkMs = Math.round(performance.now() - t0);
      paint();
    };
    const history = trimHistory(msgs.map(({ role, content }) => ({ role, content })), ctxN);
    try {
      const res =
        provider === "browser"
          ? {
              text: await openGenerate({
                messages: [...(cur.system ? [{ role: "system" as const, content: cur.system }] : []), ...history],
                temperature: temp,
                maxNew: maxTok || 1024,
                signal: ac.signal,
                onText,
                onThink,
              }),
              usage: undefined,
              citations: undefined,
            }
          : await chat({
              provider,
              model,
              system: cur.system || undefined,
              messages: history,
              temperature: isReasoning(provider, model) ? undefined : temp,
              maxTokens: maxTok || undefined,
              signal: ac.signal,
              onText,
            });
      if (think != null && thinkMs == null) thinkMs = Math.round(performance.now() - t0);
      const done: Conv = { ...cv, messages: [...msgs, reply(res.text, { usage: res.usage, citations: res.citations, ms: Math.round(performance.now() - t0) })], updated: Date.now() };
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
      const keep = !!partial || !!think;
      const kept: Conv = { ...cv, messages: keep ? [...msgs, reply(partial, { ms: Math.round(performance.now() - t0) })] : msgs, updated: Date.now() };
      setCur((x) => (x.id === cv.id ? kept : x));
      if (keep) persist(kept);
      if (m) {
        setErr(m);
        if (!keep) {
          // Give the message back so nothing typed is lost.
          setCur((x) => (x.id === cv.id ? { ...x, messages: base } : x));
          setDraft(typed);
          setFiles(attach);
        }
      }
    } finally {
      setBusy(false);
      abort.current = null;
    }
  }
  const stop = () => abort.current?.abort();
  useEffect(() => {
    if (!pending || !omReady || !browser || busy) return;
    const p = pending;
    setPending(null);
    send(p.text, cur.messages, p.files);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pending, omReady, browser, busy]);
  useEffect(() => {
    // Switching away from the free model hands a waiting message back to the box.
    if (!browser && pending) {
      setDraft(pending.text);
      setFiles(pending.files);
      setPending(null);
    }
  }, [browser, pending]);

  // Follow the answer while it streams, unless the reader scrolled up.
  useLayoutEffect(() => {
    const el = scroller.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [cur.messages, busy]);
  // Late layout (code cards, fonts) also grows the thread; keep following it.
  const inner = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = scroller.current;
    const body = inner.current;
    if (!el || !body || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => stick.current && (el.scrollTop = el.scrollHeight));
    ro.observe(body);
    return () => ro.disconnect();
  }, [cur.id, cur.messages.length > 0]);
  const onScroll = () => {
    const el = scroller.current;
    if (!el) return;
    // Stop following only when the reader moves up; scroll events arrive a frame late, after new text was added.
    const near = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
    if (near) stick.current = true;
    else if (el.scrollTop < lastTop.current - 2) stick.current = false;
    lastTop.current = el.scrollTop;
    setAtBottom(near || stick.current);
  };
  const toBottom = () => {
    const el = scroller.current;
    if (!el) return;
    stick.current = true;
    el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  };

  // composer grows with its text, up to about ten lines
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = Math.min(el.scrollHeight, 240) + "px";
  }, [draft]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const inChat = document.activeElement?.closest("[data-ai-chat]");
      if (e.key === "Escape" && abort.current) {
        e.preventDefault();
        stop();
      }
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === "o") {
        e.preventDefault();
        newChat();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k" && inChat) {
        e.preventDefault();
        newChat();
      } else if ((e.ctrlKey || e.metaKey) && e.key === "/" && inChat) {
        e.preventDefault();
        box.current?.focus();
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
    setFiles([]);
    setEditing(null);
    if (narrow()) setSideOpen(false);
    requestAnimationFrame(() => box.current?.focus());
  }
  function openConv(cv: Conv) {
    stop();
    setCur(cv);
    if ((PROVS as readonly string[]).includes(cv.provider)) setProvider(cv.provider);
    if (cv.model) cv.provider === "browser" ? modelById(cv.model) && chooseModel(cv.model as OpenModelId) : setModelState(cv.model);
    setErr(null);
    setEditing(null);
    stick.current = true;
    if (narrow()) setSideOpen(false);
  }
  async function rename(cv: Conv, title: string) {
    setRenaming(null);
    const tt = title.trim().slice(0, 120);
    if (!tt || tt === cv.title) return;
    const next = { ...cv, title: tt };
    if (cv.id === cur.id) setCur((x) => ({ ...x, title: tt }));
    if (next.messages.length) await persist(next);
  }
  async function togglePin(cv: Conv) {
    const next = { ...cv, pinned: !cv.pinned };
    if (cv.id === cur.id) setCur((x) => ({ ...x, pinned: next.pinned }));
    try {
      await putItem(COLL, next);
    } catch {}
    reload();
  }
  // Read an answer aloud with the browser's own voices (speechSynthesis; nothing is sent anywhere by us).
  const [speaking, setSpeaking] = useState<number | null>(null);
  const canSpeak = typeof window !== "undefined" && "speechSynthesis" in window;
  function speak(i: number, text: string) {
    const ss = window.speechSynthesis;
    ss.cancel();
    if (speaking === i) return setSpeaking(null);
    const plain = text
      .replace(/```[\s\S]*?```/g, " ")
      .replace(/`([^`]*)`/g, "$1")
      .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
      .replace(/[*_#>|~-]+/g, " ");
    const u = new SpeechSynthesisUtterance(plain);
    u.lang = document.documentElement.lang || "en";
    u.onend = u.onerror = () => setSpeaking((x) => (x === i ? null : x));
    setSpeaking(i);
    ss.speak(u);
  }
  useEffect(() => () => (canSpeak ? window.speechSynthesis.cancel() : undefined), [canSpeak]);
  async function remove(cv: Conv) {
    await removeItem(COLL, cv.id);
    if (cv.id === cur.id) newChat();
    reload();
  }
  const lastUser = [...cur.messages].reverse().findIndex((m) => m.role === "user");
  const lastUserIdx = lastUser < 0 ? -1 : cur.messages.length - 1 - lastUser;
  function regenerate() {
    if (lastUserIdx < 0) return;
    const u = cur.messages[lastUserIdx];
    send(shownText(u), cur.messages.slice(0, lastUserIdx), u.files ?? []);
  }
  function startEdit(i: number) {
    if (busy) return;
    setEditing(i);
    setEditText(shownText(cur.messages[i]));
  }
  function saveEdit(i: number) {
    const u = cur.messages[i];
    send(editText, cur.messages.slice(0, i), u.files ?? []);
  }

  async function addFiles(list: FileList | File[]) {
    setFileErr(null);
    const out: Attach[] = [];
    for (const f of Array.from(list)) {
      if (files.length + out.length >= MAX_FILES) {
        setFileErr(fmt(t.fileTooMany, { n: MAX_FILES }));
        break;
      }
      const looksText = f.type.startsWith("text/") || /json|xml|javascript|yaml|csv|sql/.test(f.type) || TEXT_EXT.test(f.name);
      if (!looksText) {
        setFileErr(fmt(t.fileNotText, { name: f.name }));
        continue;
      }
      if (f.size > MAX_FILE) {
        setFileErr(fmt(t.fileTooBig, { name: f.name, size: formatBytes(MAX_FILE) }));
        continue;
      }
      out.push({ name: f.name, size: f.size, text: await f.text() });
    }
    if (out.length) setFiles((x) => [...x, ...out]);
  }

  const totals = cur.messages.reduce((a, m) => ({ i: a.i + (m.usage?.input ?? 0), o: a.o + (m.usage?.output ?? 0) }), { i: 0, o: 0 });
  const cost = price && !isLocal(provider) && (totals.i || totals.o) ? (totals.i * price.in + totals.o * price.out) / 1e6 : null;
  const shown = q.trim() ? convs.filter((x) => (x.title + " " + x.messages.map((m) => m.content).join(" ")).toLowerCase().includes(q.trim().toLowerCase())) : convs;
  const groups = [
    { g: "pinned", items: shown.filter((x) => x.pinned) },
    ...(["today", "yesterday", "week", "older"] as const).map((g) => ({ g, items: shown.filter((x) => !x.pinned && groupOf(x.updated) === g) })),
  ].filter((x) => x.items.length);
  const fileBase = (cur.title || "chat").replace(/[^\p{L}\p{N}]+/gu, "-").slice(0, 40) || "chat";
  const canSend = (draft.trim() || files.length) && !busy;
  const empty = !cur.messages.length && !pending;

  const pct = om.total ? Math.round((om.loaded / om.total) * 100) : 0;
  function DownloadState() {
    if (omBusy || om.phase === "paused")
      return (
        <div className="w-full max-w-sm space-y-2 text-start" aria-live="polite">
          <ProgressBar value={om.phase === "downloading" || om.phase === "paused" ? pct / 100 : null} size="sm" />
          <div className="flex items-center justify-between gap-2 text-xs text-text-secondary">
            <span>{om.phase === "downloading" || om.phase === "paused" ? fmt(t.dlProgress, { pct }) : om.phase === "warmup" ? c.omWarmup : c.omLoading}</span>
            {om.phase === "downloading" && (
              <Button type="button" size="sm" variant="ghost" onClick={pauseOpen}>
                {c.omPause}
              </Button>
            )}
            {om.phase === "paused" && (
              <Button type="button" size="sm" variant="secondary" onClick={startDownload}>
                {c.omResume}
              </Button>
            )}
          </div>
        </div>
      );
    return (
      <div className="flex flex-wrap items-center justify-center gap-2">
        {needDownload && (
          <Button type="button" variant="primary" size="sm" className="gap-1.5" onClick={startDownload}>
            <Download size={14} aria-hidden="true" />
            {fmt(t.downloadFree, { size: dlSize })}
          </Button>
        )}
        <Button type="button" variant="ghost" size="sm" onClick={() => setSetupOpen(true)}>
          {t.chooseModel}
        </Button>
      </div>
    );
  }

  const sidebar = (
    <aside
      className={cn(
        "flex w-64 shrink-0 flex-col border-e border-border bg-surface-section/60",
        "max-lg:absolute max-lg:inset-y-0 max-lg:start-0 max-lg:z-30 max-lg:bg-surface-card max-lg:shadow-xl",
        !sideOpen && "hidden",
      )}
      aria-label={t.chatsList}
    >
      <div className="space-y-2 p-2.5">
        <div className="flex items-center gap-1.5">
          <Button type="button" variant="secondary" size="sm" className="flex-1 justify-start gap-2" onClick={newChat}>
            <SquarePen size={15} aria-hidden="true" />
            {t.newChat}
          </Button>
          <IconButton size="sm" label={t.hideChats} onClick={() => setSideOpen(false)}>
            <PanelLeft size={16} aria-hidden="true" />
          </IconButton>
        </div>
        {convs.length > 0 && (
          <div className="relative">
            <Search size={14} aria-hidden="true" className="pointer-events-none absolute start-2.5 top-1/2 -translate-y-1/2 text-text-tertiary" />
            <Input aria-label={t.searchChats} placeholder={t.searchChats} value={q} onChange={(e) => setQ(e.target.value)} className="h-8 ps-8 text-[13px]" />
          </div>
        )}
      </div>
      <nav className="min-h-0 flex-1 space-y-3 overflow-y-auto px-2 pb-2" aria-label={fmt(t.history, { n: convs.length })}>
        {lockedCount > 0 && <p className="px-1.5 text-xs text-text-tertiary">{fmt(t.lockedChats, { n: lockedCount })}</p>}
        {!convs.length && <p className="px-1.5 pt-1 text-xs leading-5 text-text-tertiary">{t.noChats}</p>}
        {convs.length > 0 && !shown.length && <p className="px-1.5 text-xs text-text-tertiary">{t.noMatches}</p>}
        {groups.map(({ g, items }) => (
          <div key={g}>
            <p className="px-1.5 pb-1 text-[11px] font-semibold uppercase tracking-wide text-text-tertiary">{t["grp_" + g]}</p>
            <ul className="space-y-px">
              {items.map((cv) => (
                <li key={cv.id} className={cn("group relative flex items-center rounded-lg", cv.id === cur.id ? "bg-surface-card shadow-xs" : "hover:bg-surface-card/70")}>
                  {renaming === cv.id ? (
                    <input
                      autoFocus
                      aria-label={t.rename}
                      value={renameText}
                      onChange={(e) => setRenameText(e.target.value)}
                      onBlur={() => rename(cv, renameText)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") rename(cv, renameText);
                        if (e.key === "Escape") {
                          e.stopPropagation();
                          setRenaming(null);
                        }
                      }}
                      className="m-0.5 h-7 w-full rounded-md border border-brand-primary bg-surface-card px-2 text-[13px] outline-none"
                      dir="auto"
                    />
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => openConv(cv)}
                        onDoubleClick={() => (setRenaming(cv.id), setRenameText(cv.title))}
                        className={cn("flex min-w-0 flex-1 items-center gap-2 px-2 py-1.5 text-start text-[13px]", cv.id === cur.id ? "font-medium text-text-primary" : "text-text-secondary")}
                        title={cv.title}
                        aria-current={cv.id === cur.id ? "true" : undefined}
                      >
                        <ProvIcon p={cv.provider} size={13} className="shrink-0 text-text-tertiary" />
                        <span className="truncate" dir="auto">
                          {cv.title || t.untitled}
                        </span>
                      </button>
                      <span className="absolute inset-y-0 end-0 flex items-center rounded-e-lg bg-surface-card ps-1 opacity-0 shadow-[-8px_0_8px_-4px_rgb(var(--fx-surface-card))] transition-opacity group-hover:opacity-100 group-focus-within:opacity-100 rtl:shadow-[8px_0_8px_-4px_rgb(var(--fx-surface-card))] [@media(hover:none)]:static [@media(hover:none)]:opacity-100 [@media(hover:none)]:shadow-none">
                        <IconButton size="sm" label={fmt(cv.pinned ? t.unpinChat : t.pinChat, { title: cv.title })} onClick={() => togglePin(cv)}>
                          {cv.pinned ? <PinOff size={13} aria-hidden="true" /> : <Pin size={13} aria-hidden="true" />}
                        </IconButton>
                        <IconButton size="sm" label={fmt(t.renameChat, { title: cv.title })} onClick={() => (setRenaming(cv.id), setRenameText(cv.title))}>
                          <Pencil size={13} aria-hidden="true" />
                        </IconButton>
                        <IconButton size="sm" label={fmt(t.deleteChat, { title: cv.title })} onClick={() => remove(cv)}>
                          <Trash2 size={13} aria-hidden="true" />
                        </IconButton>
                      </span>
                    </>
                  )}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>
      <p className="flex items-start gap-1.5 border-t border-border px-3 py-2.5 text-[11px] leading-4 text-text-tertiary">
        <KeyRound size={12} aria-hidden="true" className="mt-0.5 shrink-0" />
        {saveMode === "off" ? t.keepOffHint : saveMode === "passphrase" ? t.keepPassHint : t.keepDeviceHint}
      </p>
    </aside>
  );

  const settings = (
    <aside
      className="flex w-80 shrink-0 flex-col border-s border-border bg-surface-card max-xl:absolute max-xl:inset-y-0 max-xl:end-0 max-xl:z-30 max-xl:shadow-xl max-sm:w-full"
      aria-label={t.settings}
    >
      <div className="flex items-center justify-between border-b border-border px-4 py-2.5">
        <h3 className="flex items-center gap-2 text-sm font-semibold text-text-primary">
          <SlidersHorizontal size={15} aria-hidden="true" />
          {t.settings}
        </h3>
        <IconButton size="sm" label={t.closePanel} onClick={() => setSettingsOpen(false)}>
          <X size={15} aria-hidden="true" />
        </IconButton>
      </div>
      <div className="min-h-0 flex-1 space-y-6 overflow-y-auto p-4">
        <section className="space-y-2.5">
          <h4 className="text-xs font-semibold uppercase tracking-wide text-text-tertiary">{t.system}</h4>
          <ChipGroup label={t.systemPresets} size="sm" onPick={(k: string) => setCur((x) => ({ ...x, system: t[k] }))} options={SYSTEM_PRESETS.map((k) => ({ value: k, label: t[k + "Name"] }))} />
          <Textarea aria-label={t.system} rows={5} dir="auto" value={cur.system} onChange={(e) => setCur((x) => ({ ...x, system: e.target.value }))} placeholder={t.systemPh} />
          {cur.system && (
            <button type="button" className="text-xs text-text-tertiary underline-offset-2 hover:text-text-secondary hover:underline" onClick={() => setCur((x) => ({ ...x, system: "" }))}>
              {t.systemClear}
            </button>
          )}
        </section>
        <section className="space-y-4">
          <h4 className="text-xs font-semibold uppercase tracking-wide text-text-tertiary">{t.answers}</h4>
          {(browser || !isReasoning(provider, model)) && <Slider label={t.temperature} min={0} max={2} step={0.1} value={temp} onChange={setTemp} showValue formatValue={(v: number) => v.toFixed(1)} />}
          <Slider label={t.context} min={2} max={60} step={2} value={ctxN} onChange={setCtxN} showValue formatValue={(v: number) => fmt(t.contextN, { n: v })} />
          <NumberField label={t.maxTokens} min={0} max={200000} step={256} value={maxTok || null} allowEmpty placeholder={t.maxTokensAuto} onChange={(v) => setMaxTok(v ?? 0)} />
        </section>
        <section className="space-y-2.5">
          <h4 className="text-xs font-semibold uppercase tracking-wide text-text-tertiary">{t.keepChats}</h4>
          <ChipGroup
            label={t.keepChats}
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
          <p className="text-xs leading-5 text-text-tertiary">{saveMode === "off" ? t.keepOffHint : saveMode === "passphrase" ? t.keepPassHint : t.keepDeviceHint}</p>
          {convs.length > 0 && (
            <Button type="button" size="sm" variant="ghost" className="gap-1.5 text-semantic-error" onClick={() => setConfirmAll(true)}>
              <Trash2 size={13} aria-hidden="true" />
              {t.deleteAll}
            </Button>
          )}
        </section>
        <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={() => setKeysOpen(true)}>
          <Keyboard size={14} aria-hidden="true" />
          {t.shortcuts}
        </Button>
        <p className="text-xs leading-5 text-text-tertiary">{browser ? t.privacyOpen : t.privacy}</p>
      </div>
    </aside>
  );

  return (
    <div
      data-ai-chat=""
      className="tool-frame tool-frame-fill relative flex h-[clamp(36rem,calc(100dvh-8rem),62rem)] overflow-hidden rounded-2xl border border-border bg-surface-card shadow-card"
      onDragOver={(e) => e.dataTransfer.types.includes("Files") && e.preventDefault()}
      onDrop={(e) => {
        if (!e.dataTransfer.files.length) return;
        e.preventDefault();
        addFiles(e.dataTransfer.files);
      }}
    >
      {sidebar}
      {sideOpen && <button type="button" aria-label={t.hideChats} tabIndex={-1} className="absolute inset-0 z-20 bg-black/20 lg:hidden" onClick={() => setSideOpen(false)} />}

      <section className="flex min-w-0 flex-1 flex-col" aria-label={t.thread}>
        {/* top bar */}
        <header className="flex items-center gap-1.5 border-b border-border px-2.5 py-2">
          {!sideOpen && (
            <>
              <IconButton size="sm" label={t.showChats} onClick={() => setSideOpen(true)}>
                <PanelLeft size={16} aria-hidden="true" />
              </IconButton>
              <IconButton size="sm" label={t.newChat} onClick={newChat}>
                <SquarePen size={16} aria-hidden="true" />
              </IconButton>
            </>
          )}
          <button
            type="button"
            aria-haspopup="dialog"
            onClick={() => setSetupOpen((v) => !v)}
            className="flex min-w-0 items-center gap-2 rounded-lg px-2 py-1 text-start hover:bg-surface-section"
            title={t.changeModel}
          >
            <span className={cn("grid size-7 shrink-0 place-items-center rounded-lg", browser ? "bg-semantic-success/10 text-semantic-success" : "border border-border bg-surface-card text-text-primary")}>
              <ProvIcon p={provider} />
            </span>
            <span className="min-w-0">
              <span className="block truncate text-sm font-semibold text-text-primary" dir="auto">
                {modelName}
              </span>
              <span className="flex items-center gap-1 text-[11px] text-text-tertiary">
                <span className={cn("size-1.5 rounded-full", key.ready ? "bg-semantic-success" : "bg-semantic-warning")} aria-hidden="true" />
                {provName}
                {key.ready
                  ? ""
                  : ` · ${browser ? (om.phase === "downloading" ? fmt(t.statusDownloading, { pct: Math.round((om.loaded / om.total) * 100) }) : t.statusDownload) : t.statusKey}`}
              </span>
            </span>
            <ChevronDown size={14} aria-hidden="true" className="shrink-0 text-text-tertiary" />
          </button>
          <div className="ms-auto flex items-center gap-1">
            {(totals.i > 0 || totals.o > 0) && (
              <span className="hidden px-1 text-xs text-text-tertiary md:inline" dir="auto">
                {fmt(t.chatTokens, { i: totals.i, o: totals.o })}
                {cost != null && ` · ${fmt(t.chatCost, { cost: usd(cost) })}`}
              </span>
            )}
            {cur.messages.length > 0 && (
              <>
                <IconButton ref={exportBtn} size="sm" label={t.export} aria-expanded={exportOpen} onClick={() => setExportOpen((v) => !v)}>
                  <Download size={16} aria-hidden="true" />
                </IconButton>
                <PickerPopover anchor={exportBtn} open={exportOpen} onClose={() => setExportOpen(false)} align="end" label={t.export}>
                  <div className="w-52 p-1">
                    {[
                      [t.exportMd, () => download(toMarkdown(cur, t), `${fileBase}.md`, "text/markdown;charset=utf-8"), FileText],
                      [t.exportJson, () => download(JSON.stringify({ title: cur.title, provider: cur.provider, model: cur.model, system: cur.system, messages: cur.messages, exported: new Date().toISOString() }, null, 2), `${fileBase}.json`, "application/json"), Code],
                      [t.copyChat, () => copyText(toMarkdown(cur, t)), Copy],
                    ].map(([label, run, Icon]) => {
                      const I = Icon as typeof Copy;
                      return (
                        <button
                          key={label as string}
                          type="button"
                          className="flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-start text-sm text-text-primary hover:bg-surface-section"
                          onClick={() => ((run as () => void)(), setExportOpen(false))}
                        >
                          <I size={15} aria-hidden="true" className="text-text-tertiary" />
                          {label as string}
                        </button>
                      );
                    })}
                  </div>
                </PickerPopover>
              </>
            )}
            <IconButton size="sm" label={t.settings} aria-expanded={settingsOpen} onClick={() => setSettingsOpen((v) => !v)} className={cn(settingsOpen && "bg-surface-section text-text-primary")}>
              <SlidersHorizontal size={16} aria-hidden="true" />
            </IconButton>
          </div>
        </header>

        {/* thread */}
        <div className="relative min-h-0 flex-1">
          <div ref={scroller} onScroll={onScroll} className="h-full overflow-y-auto" aria-live="polite" aria-busy={busy}>
            {empty ? (
              <div className="mx-auto flex min-h-full max-w-2xl flex-col items-center justify-center gap-6 px-4 py-10 text-center">
                <span className="grid size-12 place-items-center rounded-2xl bg-brand-primary-light text-brand-primary">
                  <Sparkles size={24} aria-hidden="true" />
                </span>
                <div className="space-y-1.5">
                  <h3 className="text-xl font-semibold text-text-primary">{t.greeting}</h3>
                  <p className="text-sm text-text-secondary">{browser ? (key.ready ? t.emptyOpen : t.emptyOpenNoModel) : key.ready ? t.empty : t.emptyNoKey}</p>
                </div>
                {!key.ready && !browser && (
                  <Button type="button" variant="primary" size="sm" className="gap-1.5" onClick={() => setSetupOpen(true)}>
                    <KeyRound size={14} aria-hidden="true" />
                    {t.setupKey}
                  </Button>
                )}
                {browser && !omReady && !pending && <DownloadState />}
                <ul className="grid w-full gap-2 sm:grid-cols-2" aria-label={t.suggestions}>
                  {SUGGESTIONS.map(({ k, icon: I }) => (
                    <li key={k}>
                      <button
                        type="button"
                        onClick={() => (setDraft(t[k]), box.current?.focus())}
                        className="flex h-full w-full items-start gap-3 rounded-xl border border-border bg-surface-card p-3 text-start shadow-xs transition hover:-translate-y-px hover:border-border-hover hover:shadow-sm"
                      >
                        <I size={16} aria-hidden="true" className="mt-0.5 shrink-0 text-brand-primary" />
                        <span className="min-w-0">
                          <span className="block text-[13px] font-medium text-text-primary">{t[k + "Title"]}</span>
                          <span className="line-clamp-2 text-xs text-text-tertiary">{t[k]}</span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              <div ref={inner} className="mx-auto max-w-3xl space-y-6 px-4 py-6">
                {cur.messages.map((m, i) => {
                  const last = i === cur.messages.length - 1;
                  const streaming = busy && last && m.role === "assistant";
                  if (m.role === "user")
                    return (
                      <div key={i} className="group flex flex-col items-end gap-1">
                        {editing === i ? (
                          <div className="w-full max-w-[85%] space-y-2 rounded-2xl border border-border bg-surface-section p-2">
                            <Textarea
                              aria-label={t.editMsg}
                              autoFocus
                              rows={3}
                              dir="auto"
                              value={editText}
                              onChange={(e) => setEditText(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                                  e.preventDefault();
                                  saveEdit(i);
                                } else if (e.key === "Escape") {
                                  e.stopPropagation();
                                  setEditing(null);
                                }
                              }}
                              className="resize-none"
                            />
                            <div className="flex justify-end gap-1.5">
                              <Button type="button" size="sm" variant="ghost" onClick={() => setEditing(null)}>
                                {t.cancel}
                              </Button>
                              <Button type="button" size="sm" variant="primary" disabled={!editText.trim() || busy} onClick={() => saveEdit(i)}>
                                {t.saveSend}
                              </Button>
                            </div>
                          </div>
                        ) : (
                          <>
                            {m.files?.length ? (
                              <div className="flex max-w-[85%] flex-wrap justify-end gap-1.5">
                                {m.files.map((f) => (
                                  <span key={f.name} className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface-card px-2 py-1 text-xs text-text-secondary">
                                    <FileText size={13} aria-hidden="true" />
                                    <span className="max-w-40 truncate" dir="auto">
                                      {f.name}
                                    </span>
                                  </span>
                                ))}
                              </div>
                            ) : null}
                            {shownText(m) && (
                              <div className="max-w-[85%] whitespace-pre-wrap break-words rounded-2xl rounded-ee-md bg-brand-primary-light px-4 py-2.5 text-[15px] leading-6 text-text-primary" dir="auto">
                                {shownText(m)}
                              </div>
                            )}
                            <div className="flex items-center opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100 [@media(hover:none)]:opacity-100">
                              <CopyBtn text={shownText(m)} label={c.copy} done={t.copied} />
                              {!busy && (
                                <IconButton size="sm" label={t.editMsg} onClick={() => startEdit(i)}>
                                  <Pencil size={14} aria-hidden="true" />
                                </IconButton>
                              )}
                            </div>
                          </>
                        )}
                      </div>
                    );
                  return (
                    <div key={i} className="group flex gap-3">
                      <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-full border border-border bg-surface-card text-text-primary shadow-xs" aria-hidden="true">
                        <ProvIcon p={cur.provider} size={14} />
                      </span>
                      <div className="min-w-0 flex-1">
                        {m.think != null && <ThinkBlock text={m.think} ms={m.thinkMs} live={streaming && m.thinkMs == null} t={t} />}
                        {m.content ? <Markdown text={m.content} c={c} /> : m.think != null ? null : <Dots label={t.thinking} />}
                        {streaming && m.content && <span className="ms-0.5 inline-block h-4 w-1.5 animate-pulse rounded-sm bg-brand-primary align-text-bottom motion-reduce:animate-none" aria-hidden="true" />}
                        {m.citations?.length ? (
                          <ol className="mt-3 flex flex-wrap gap-1.5 text-xs">
                            {m.citations.map((u, n) => (
                              <li key={u}>
                                <a href={u} target="_blank" rel="noopener noreferrer nofollow" dir="ltr" className="inline-flex max-w-64 items-center gap-1 truncate rounded-full border border-border px-2 py-0.5 text-text-secondary hover:border-brand-primary hover:text-brand-primary">
                                  <span className="font-semibold">{n + 1}</span>
                                  <span className="truncate">{u.replace(/^https?:\/\/(www\.)?/, "").split("/")[0]}</span>
                                </a>
                              </li>
                            ))}
                          </ol>
                        ) : null}
                        {m.content && !streaming && (
                          <div className={cn("mt-1.5 flex flex-wrap items-center gap-0.5 text-xs text-text-tertiary", !last && "opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100 [@media(hover:none)]:opacity-100")}>
                            <CopyBtn text={m.content} label={c.copy} done={t.copied} />
                            {canSpeak && (
                              <IconButton size="sm" label={speaking === i ? t.stopReading : t.readAloud} aria-pressed={speaking === i} onClick={() => speak(i, m.content)}>
                                {speaking === i ? <Square size={12} aria-hidden="true" className="fill-current" /> : <Volume2 size={14} aria-hidden="true" />}
                              </IconButton>
                            )}
                            {last && (
                              <IconButton size="sm" label={t.regenerate} onClick={regenerate} disabled={busy}>
                                <RefreshCw size={14} aria-hidden="true" />
                              </IconButton>
                            )}
                            <span className="ms-1.5" dir="ltr">
                              {m.model}
                              {m.usage?.output != null && ` · ${fmt(t.tokens, { i: m.usage.input ?? 0, o: m.usage.output })}`}
                              {m.ms ? ` · ${(m.ms / 1000).toFixed(1)} s` : ""}
                            </span>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
                {pending && (
                  <div className="flex flex-col items-end gap-2">
                    {pending.text && (
                      <div className="max-w-[85%] whitespace-pre-wrap break-words rounded-2xl rounded-ee-md bg-brand-primary-light/60 px-4 py-2.5 text-[15px] leading-6 text-text-primary" dir="auto">
                        {pending.text}
                      </div>
                    )}
                    <div className="w-full max-w-sm space-y-2 rounded-xl border border-border bg-surface-section/60 p-3">
                      <p className="text-xs text-text-secondary">{t.pendingNote}</p>
                      <DownloadState />
                      <button
                        type="button"
                        className="text-xs text-text-tertiary underline-offset-2 hover:underline"
                        onClick={() => (setDraft(pending.text), setFiles(pending.files), setPending(null))}
                      >
                        {t.pendingCancel}
                      </button>
                    </div>
                  </div>
                )}
                {err && (
                  <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-semantic-error/30 bg-semantic-error/10 px-3.5 py-2.5 text-sm text-semantic-error">
                    <span>{err}</span>
                    <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={() => (setErr(null), draft || files.length ? send(draft) : regenerate())}>
                      <RefreshCw size={13} aria-hidden="true" />
                      {t.retry}
                    </Button>
                  </div>
                )}
              </div>
            )}
          </div>
          {!atBottom && !empty && (
            <IconButton size="sm" variant="secondary" label={t.scrollDown} onClick={toBottom} className="absolute bottom-3 start-1/2 z-10 -translate-x-1/2 rounded-full shadow-md rtl:translate-x-1/2">
              <ArrowDown size={15} aria-hidden="true" />
            </IconButton>
          )}
        </div>

        {/* composer */}
        <div className="px-3 pb-3 pt-1 sm:px-4">
          <form
            className="mx-auto max-w-3xl rounded-3xl border border-border bg-surface-card p-2 shadow-raised transition-shadow focus-within:border-border-hover focus-within:shadow-raised-hover"
            onSubmit={(e) => {
              e.preventDefault();
              send(draft);
            }}
          >
            {files.length > 0 && (
              <ul className="flex flex-wrap gap-1.5 px-1.5 pb-1.5 pt-0.5" aria-label={t.attached}>
                {files.map((f, n) => (
                  <li key={f.name + n} className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface-section py-1 pe-1 ps-2 text-xs text-text-secondary">
                    <FileText size={13} aria-hidden="true" />
                    <span className="max-w-40 truncate" dir="auto">
                      {f.name}
                    </span>
                    <span className="text-text-tertiary">{formatBytes(f.size)}</span>
                    <button type="button" aria-label={fmt(t.removeFile, { name: f.name })} className="grid size-5 place-items-center rounded hover:bg-surface-card" onClick={() => setFiles((x) => x.filter((_, j) => j !== n))}>
                      <X size={12} aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <textarea
              ref={box}
              aria-label={t.message}
              rows={1}
              dir="auto"
              value={draft}
              placeholder={key.ready ? t.messagePh : browser ? t.messagePhNoModel : t.messagePhNoKey}
              onChange={(e) => setDraft(e.target.value)}
              onPaste={(e) => {
                const fl = e.clipboardData.files;
                if (fl.length) {
                  e.preventDefault();
                  addFiles(fl);
                }
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  send(draft);
                } else if (e.key === "ArrowUp" && !draft && lastUserIdx >= 0 && !busy) {
                  e.preventDefault();
                  startEdit(lastUserIdx);
                }
              }}
              className="block max-h-60 min-h-11 w-full resize-none bg-transparent px-2.5 py-2 text-[15px] leading-6 text-text-primary outline-none placeholder:text-text-tertiary"
            />
            <div className="flex items-center gap-1 px-0.5">
              <input
                ref={fileInput}
                type="file"
                multiple
                hidden
                accept=".txt,.md,.markdown,.csv,.tsv,.json,.jsonl,.xml,.html,.css,.js,.mjs,.ts,.tsx,.jsx,.py,.rb,.go,.rs,.java,.kt,.swift,.c,.h,.cpp,.cs,.php,.sh,.sql,.yml,.yaml,.toml,.ini,.log,.srt,.vtt,text/*"
                onChange={(e) => (e.target.files && addFiles(e.target.files), (e.target.value = ""))}
              />
              <IconButton size="sm" label={t.attach} title={t.attachHint} onClick={() => fileInput.current?.click()}>
                <Paperclip size={16} aria-hidden="true" />
              </IconButton>
              <button
                type="button"
                onClick={() => setSettingsOpen(true)}
                className={cn(
                  "inline-flex h-7 max-w-48 items-center gap-1.5 truncate rounded-full border px-2.5 text-xs",
                  cur.system ? "border-brand-primary/40 bg-brand-primary-light text-brand-primary" : "border-border text-text-tertiary hover:text-text-secondary",
                )}
                title={cur.system || t.systemAdd}
              >
                <SlidersHorizontal size={12} aria-hidden="true" className="shrink-0" />
                <span className="truncate">{cur.system ? t.systemOn : t.systemShort}</span>
              </button>
              <span className="ms-auto hidden pe-1 text-[11px] text-text-tertiary sm:inline">{draft.length > 0 ? fmt(t.approxTokens, { n: Math.ceil(compose(draft, files).length / 4) }) : ""}</span>
              {busy ? (
                <IconButton size="md" variant="secondary" label={t.stop} onClick={stop} className="ms-auto rounded-full sm:ms-0">
                  <Square size={13} aria-hidden="true" className="fill-current" />
                </IconButton>
              ) : (
                <button
                  type="submit"
                  aria-label={t.send}
                  title={t.send}
                  disabled={!canSend}
                  className="ms-auto grid size-9 place-items-center rounded-full bg-brand-primary text-white shadow-sm transition hover:bg-brand-primary-hover disabled:cursor-not-allowed disabled:bg-surface-section disabled:text-text-tertiary disabled:shadow-none sm:ms-0"
                >
                  <ArrowUp size={18} aria-hidden="true" />
                </button>
              )}
            </div>
          </form>
          {fileErr && (
            <p role="alert" className="mx-auto mt-1.5 max-w-3xl text-xs text-semantic-error">
              {fileErr}
            </p>
          )}
          <p className="mx-auto mt-1.5 max-w-3xl text-center text-[11px] text-text-tertiary">{browser ? t.footOpen : t.footKey}</p>
        </div>
      </section>

      {settingsOpen && settings}

      <Modal
        open={setupOpen}
        onClose={() => setSetupOpen(false)}
        title={t.setupTitle}
        closeLabel={t.closePanel}
        wide
        footer={
          needDownload ? (
            <>
              <Button type="button" size="sm" variant="ghost" onClick={() => setSetupOpen(false)}>
                {t.close}
              </Button>
              <Button type="button" size="sm" variant="primary" className="gap-1.5" onClick={() => (startDownload(), setSetupOpen(false))}>
                <Download size={14} aria-hidden="true" />
                {fmt(t.downloadStart, { size: dlSize })}
              </Button>
            </>
          ) : (
            <Button type="button" size="sm" variant="primary" onClick={() => setSetupOpen(false)}>
              {t.done}
            </Button>
          )
        }
      >
        <div className="space-y-5">
          <section className="space-y-2">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-text-tertiary">{t.engine}</h3>
            <div role="radiogroup" aria-label={t.provider} className="space-y-3">
              {(
                [
                  ["", ["browser"]],
                  [t.grpKey, CHAT_PROVIDERS.filter((p) => !isLocal(p) && p !== "custom")],
                  [t.grpLocal, CHAT_PROVIDERS.filter((p) => isLocal(p) || p === "custom")],
                ] as [string, Prov[]][]
              ).map(([head, list]) => (
                <div key={head || "free"} className="space-y-1.5">
                  {head && <p className="text-xs font-medium text-text-secondary">{head}</p>}
                  <div className={cn("grid gap-1.5", list.length > 1 && "grid-cols-2 sm:grid-cols-3")}>
                    {list.map((p) => {
                      const on = p === provider;
                      const big = p === "browser";
                      const saved = p !== "browser" && PROVIDERS[p]?.auth.kind !== "none" && vault.has(p);
                      return (
                        <button
                          key={p}
                          type="button"
                          role="radio"
                          aria-checked={on}
                          data-autofocus={on ? "" : undefined}
                          onClick={() => {
                            if (on) return;
                            setProvider(p);
                            if (p !== "browser") setModelState(DEFAULT_MODELS[p as ChatProvider]);
                          }}
                          className={cn(
                            "flex min-w-0 items-center gap-2 rounded-xl border text-start transition",
                            big ? "px-3 py-2.5" : "px-2.5 py-1.5",
                            on ? "border-brand-primary bg-brand-primary-light/60 shadow-xs" : "border-border hover:border-border-hover hover:bg-surface-section",
                          )}
                        >
                          <span className={cn("grid shrink-0 place-items-center rounded-lg", big ? "size-8 bg-semantic-success/10 text-semantic-success" : "size-6 text-text-primary")}>
                            <ProvIcon p={p} size={big ? 16 : 15} />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className={cn("block truncate font-medium text-text-primary", big ? "text-sm" : "text-[13px]")}>{p === "browser" ? c.omEngine : PROVIDERS[p].name}</span>
                            {big && <span className="block text-xs text-text-tertiary">{t.engBrowser}</span>}
                          </span>
                          {saved && <KeyRound size={12} aria-label={t.keySaved} className="shrink-0 text-semantic-success" />}
                          {on && <Check size={14} aria-hidden="true" className="shrink-0 text-brand-primary" />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </section>

          <section className="space-y-2.5">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-text-tertiary">{t.model}</h3>
            {browser ? (
              <OpenModelPanel c={c} />
            ) : (
              <>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Select size="sm" label={t.model} value={model} onChange={setModel} options={modelOptions} placeholder={t.modelPick} panelMinWidth={300} containerClassName="w-full" className="w-full" />
                  <Input label={t.customModel} dir="ltr" spellCheck={false} value={model} onChange={(e) => setModel(e.target.value.trim())} className="h-8 text-[13px]" />
                </div>
                {price && !isLocal(provider) && (
                  <p className="text-xs text-text-tertiary">
                    <Badge size="xs" variant="info" className="me-1.5">
                      {t.priceTag}
                    </Badge>
                    {fmt(t.priceHint, { price: per1m(price) })}
                  </p>
                )}
              </>
            )}
          </section>

          {!browser && (
            <section className="space-y-2.5">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-text-tertiary">{isLocal(provider) || provider === "custom" ? t.serverStep : t.keyStep}</h3>
              <KeyGate c={c} providers={[provider]} value={provider}>
                {(isLocal(provider) || provider === "custom") && <LocalSetup provider={provider} t={t} c={c} />}
              </KeyGate>
              {isLocal(provider) && key.ready && !models[provider]?.length && <LocalSetup provider={provider} t={t} c={c} compact />}
            </section>
          )}
        </div>
      </Modal>

      <Modal open={keysOpen} onClose={() => setKeysOpen(false)} title={t.shortcuts} closeLabel={t.closePanel}>
        <dl className="space-y-2.5 text-sm text-text-secondary">
          {[
            [t.scSend, ["Enter"]],
            [t.scNewline, ["Shift", "Enter"]],
            [t.scStop, ["Esc"]],
            [t.scEdit, ["↑"]],
            [t.scNew, ["Ctrl", "Shift", "O"]],
            [t.scFocus, ["Ctrl", "/"]],
          ].map(([label, keys]) => (
            <div key={label as string} className="flex items-center justify-between gap-3">
              <dt>{label as string}</dt>
              <dd className="flex gap-1" dir="ltr">
                {(keys as string[]).map((k) => (
                  <Kbd key={k}>{k}</Kbd>
                ))}
              </dd>
            </div>
          ))}
        </dl>
      </Modal>

      <Modal
        open={confirmAll}
        onClose={() => setConfirmAll(false)}
        title={t.deleteAll}
        closeLabel={t.closePanel}
        footer={
          <>
            <Button type="button" size="sm" variant="ghost" onClick={() => setConfirmAll(false)}>
              {t.cancel}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="danger"
              onClick={async () => {
                setConfirmAll(false);
                await clearItems(COLL);
                newChat();
                reload();
              }}
            >
              {t.deleteAllYes}
            </Button>
          </>
        }
      >
        <p className="text-sm leading-6 text-text-secondary">{fmt(t.deleteAllAsk, { n: convs.length })}</p>
      </Modal>
    </div>
  );
}
