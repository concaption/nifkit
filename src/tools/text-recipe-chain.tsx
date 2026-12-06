"use client";
import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { ArrowDown, ArrowUp, Eye, EyeOff, GripVertical, Link as LinkIcon, Plus, Sparkles, Trash2, X } from "@/components/icons";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { SearchInput } from "@/components/ui/SearchInput";
import { Select } from "@/components/ui/Select";
import { Check, CopyButton, DownloadButton, EmptyState, MiniStats, copyText, fmt, useUrlState, type ToolProps } from "./kit";
import { CATS, OPS, OP_BY_ID, PRESETS, bake, newStep, parse, serialize, suggest, type ArgSpec, type Data, type Step, type StepResult } from "./_tk-rc-dev/recipe";
import { isTyping } from "./_tk-rc-dev/print";
import { toHex } from "./_encode/bytes";

type Baked = { results: StepResult[]; out: Data | null; failedAt: number; ms: number };
const MAX_URL_INPUT = 2000;

export default function TextRecipeChain({ t, c }: ToolProps) {
  const [input, setInput] = useState("");
  const [steps, setSteps] = useState<Step[]>([]);
  const [q, setQ] = useState("");
  const [baked, setBaked] = useState<Baked | null>(null);
  const [undo, setUndo] = useState<{ step: Step; at: number } | null>(null);
  const [unknown, setUnknown] = useState<string[]>([]);
  const [drag, setDrag] = useState<number | null>(null);
  const [over, setOver] = useState<number | null>(null);
  const [armed, setArmed] = useState<number | null>(null);
  const [withInput, setWithInput] = useState(false);
  const [linkDone, setLinkDone] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const stepRefs = useRef<(HTMLLIElement | null)[]>([]);
  const focusAfter = useRef<number | null>(null);

  const recipe = useMemo(() => serialize(steps), [steps]);
  useUrlState({
    r: {
      value: recipe,
      default: "",
      maxLen: 2000,
      set: (v) => {
        const p = parse(v);
        setSteps(p.steps);
        setUnknown(p.unknown);
      },
    },
    // Read once: the input only goes into a link when the person asks for it.
    i: { value: "", default: "", maxLen: MAX_URL_INPUT, set: setInput },
  });

  // Live bake, debounced; a newer bake wins.
  const gen = useRef(0);
  useEffect(() => {
    const my = ++gen.current;
    const id = setTimeout(async () => {
      const t0 = performance.now();
      const r = await bake(input, steps);
      if (my === gen.current) setBaked({ ...r, ms: performance.now() - t0 });
    }, 150);
    return () => clearTimeout(id);
  }, [input, steps]);

  useEffect(() => {
    if (focusAfter.current != null) {
      stepRefs.current[focusAfter.current]?.focus();
      focusAfter.current = null;
    }
  });

  // "/" focuses the operation search.
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (e.key === "/" && !isTyping(e) && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        searchRef.current?.focus();
      }
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, []);

  const opName = useCallback((id: string) => t[`op_${id}`] ?? id, [t]);
  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return OPS;
    const terms = s.split(/\s+/);
    return OPS.filter((o) => {
      const hay = `${o.id} ${opName(o.id)} ${t[`hint_${o.id}`] ?? ""} ${t[`cat_${o.cat}`] ?? ""}`.toLowerCase();
      return terms.every((x) => hay.includes(x));
    });
  }, [q, opName, t]);

  const add = (id: string) => setSteps((s) => [...s, newStep(id)]);
  const addRecipe = (r: string) => setSteps((s) => [...s, ...parse(r).steps]);
  const update = (i: number, patch: Partial<Step>) => setSteps((s) => s.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const move = (i: number, to: number) => {
    if (to < 0 || to >= steps.length || to === i) return;
    setSteps((s) => {
      const n = [...s];
      const [x] = n.splice(i, 1);
      n.splice(to, 0, x);
      return n;
    });
    focusAfter.current = to;
  };
  const remove = (i: number) => {
    setUndo({ step: steps[i], at: i });
    setSteps((s) => s.filter((_, j) => j !== i));
    focusAfter.current = Math.min(i, steps.length - 2) >= 0 ? Math.min(i, steps.length - 2) : null;
  };
  const restore = () => {
    if (!undo) return;
    setSteps((s) => {
      const n = [...s];
      n.splice(Math.min(undo.at, n.length), 0, undo.step);
      return n;
    });
    setUndo(null);
  };
  const loadPreset = (id: string) => {
    const p = PRESETS.find((x) => x.id === id)!;
    setSteps(parse(p.recipe).steps);
    setInput(p.input);
    setUnknown([]);
    setUndo(null);
  };
  const clearAll = () => {
    if (steps.length) setUndo(null);
    setSteps([]);
    setInput("");
    setUnknown([]);
  };

  const onStepKey = (e: ReactKeyboardEvent<HTMLLIElement>, i: number) => {
    if (e.target !== e.currentTarget) return;
    if (e.altKey && e.key === "ArrowUp") {
      e.preventDefault();
      move(i, i - 1);
    } else if (e.altKey && e.key === "ArrowDown") {
      e.preventDefault();
      move(i, i + 1);
    } else if (e.key === "Delete" || e.key === "Backspace") {
      e.preventDefault();
      remove(i);
    } else if (e.key === "ArrowUp" && i > 0) {
      e.preventDefault();
      stepRefs.current[i - 1]?.focus();
    } else if (e.key === "ArrowDown" && i < steps.length - 1) {
      e.preventDefault();
      stepRefs.current[i + 1]?.focus();
    }
  };
  const onDrop = (e: DragEvent, to: number) => {
    e.preventDefault();
    if (drag != null) move(drag, drag < to ? to - 1 : to);
    setDrag(null);
    setOver(null);
  };

  const ideas = useMemo(() => {
    const already = recipe;
    return suggest(input).filter((r) => !already.startsWith(r));
  }, [input, recipe]);

  const out = baked?.out ?? null;
  const isBytes = out instanceof Uint8Array;
  const outText = out == null ? "" : isBytes ? toHex(out.subarray(0, 4096), " ") + (out.length > 4096 ? " ..." : "") : out;
  const outCopy = out == null ? "" : isBytes ? toHex(out) : out;
  const outBytes = out == null ? 0 : isBytes ? out.length : new TextEncoder().encode(out).length;
  const failed = baked && baked.failedAt >= 0 ? baked.results[baked.failedAt] : null;

  const copyLink = () => {
    const u = new URL(window.location.href);
    u.search = "";
    if (recipe) u.searchParams.set("r", recipe);
    if (withInput && input && input.length <= MAX_URL_INPUT) u.searchParams.set("i", input);
    void copyText(u.toString());
    setLinkDone(true);
    setTimeout(() => setLinkDone(false), 1200);
  };

  const argControl = (i: number, s: Step, a: ArgSpec) => {
    const label = t[`arg_${a.key}`] ?? a.key;
    const v = s.args[a.key];
    const set = (x: string | number | boolean) => update(i, { args: { ...s.args, [a.key]: x } });
    if (a.kind === "bool") return <Check key={a.key} label={label} v={!!v} set={set} />;
    if (a.kind === "select")
      return (
        <div key={a.key} className="min-w-[8rem]">
          <Select size="sm" aria-label={label} label={label} value={String(v)} onChange={set} options={a.options.map((o) => ({ value: o, label: t[`opt_${o}`] ?? o }))} />
        </div>
      );
    return (
      <label key={a.key} className={a.kind === "number" ? "w-24" : "min-w-[9rem] flex-1"}>
        <span className="mb-1 block text-xs font-medium text-text-secondary">{label}</span>
        <Input
          type={a.kind === "number" ? "number" : "text"}
          value={String(v)}
          min={a.kind === "number" ? a.min : undefined}
          max={a.kind === "number" ? a.max : undefined}
          dir={a.kind === "text" && a.mono ? "ltr" : undefined}
          spellCheck={false}
          className={a.kind === "text" && a.mono ? "px-2.5 py-1.5 font-mono" : "px-2.5 py-1.5"}
          onChange={(e) => set(a.kind === "number" ? Number(e.target.value) : e.target.value)}
        />
      </label>
    );
  };

  const resultBadge = (r: StepResult | undefined, off?: boolean) => {
    if (off) return <Badge size="xs">{t.disabled}</Badge>;
    if (!r) return null;
    if ("skipped" in r) return <Badge size="xs">{t.notRun}</Badge>;
    if (!r.ok) return <Badge size="xs" variant="error">{t.error}</Badge>;
    return (
      <span className="text-xs tabular-nums text-text-tertiary" dir="ltr">
        {r.out instanceof Uint8Array ? `${r.out.length} B` : `${Array.from(r.out).length} ch`} · {r.ms < 1 ? "<1" : Math.round(r.ms)} ms
      </span>
    );
  };

  return (
    <div className="grid gap-4 lg:grid-cols-[17rem_minmax(0,1fr)]">
      {/* Operations */}
      <aside className="panel order-2 flex min-w-0 flex-col gap-2 p-3 lg:order-1 lg:max-h-[46rem]" aria-label={t.operations}>
        <div
          onKeyDown={(e) => {
            if (e.key === "Enter" && e.target === searchRef.current && filtered[0]) {
              e.preventDefault();
              add(filtered[0].id);
            }
          }}
        >
          <SearchInput inputRef={searchRef} value={q} onChange={setQ} debounceMs={0} placeholder={t.searchPh} ariaLabel={t.searchOps} />
        </div>
        <div className="-mx-1 max-h-72 overflow-y-auto px-1 lg:max-h-none lg:flex-1">
          {filtered.length === 0 && <p className="px-1 py-3 text-sm text-text-tertiary">{t.noOps}</p>}
          {CATS.map((cat) => {
            const list = filtered.filter((o) => o.cat === cat);
            if (!list.length) return null;
            return (
              <div key={cat} className="mb-2">
                <p className="px-1 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wide text-text-tertiary">{t[`cat_${cat}`]}</p>
                <ul className="space-y-0.5">
                  {list.map((o) => (
                    <li key={o.id}>
                      <button
                        type="button"
                        onClick={() => add(o.id)}
                        title={t[`hint_${o.id}`] ?? ""}
                        className="group flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-start text-sm text-text-primary hover:bg-surface-section focus-visible:bg-surface-section focus-visible:outline-none"
                      >
                        <Plus size={14} aria-hidden="true" className="shrink-0 text-text-muted group-hover:text-brand-primary" />
                        <span className="min-w-0 truncate">{opName(o.id)}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
      </aside>

      <div className="order-1 min-w-0 space-y-4 lg:order-2">
        {/* Input */}
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label htmlFor="rc-input" className="label mb-0">
              {t.input}
            </label>
            <div className="flex flex-wrap gap-2">
              <Select
                size="sm"
                aria-label={t.presets}
                placeholder={t.presets}
                value=""
                onChange={loadPreset}
                options={PRESETS.map((p) => ({ value: p.id, label: t[`preset_${p.id}`] ?? p.id }))}
              />
              <Button size="sm" variant="ghost" className="gap-1.5" onClick={clearAll} disabled={!input && !steps.length}>
                <Trash2 size={15} aria-hidden="true" />
                {c.clear}
              </Button>
            </div>
          </div>
          <textarea
            id="rc-input"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            spellCheck={false}
            dir="ltr"
            rows={5}
            placeholder={t.inputPh}
            className="block w-full resize-y rounded-xl border border-border bg-surface-card px-3 py-2 font-mono text-sm text-text-primary shadow-xs placeholder:text-text-muted hover:border-border-hover focus:border-brand-primary focus:shadow-focus focus:outline-none"
          />
          {ideas.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span className="inline-flex items-center gap-1 text-text-secondary">
                <Sparkles size={14} aria-hidden="true" />
                {t.looksLike}
              </span>
              {ideas.map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => addRecipe(r)}
                  className="rounded-full border border-brand-primary/30 bg-brand-primary/5 px-2.5 py-1 text-xs font-medium text-brand-primary hover:bg-brand-primary/10 focus-visible:shadow-focus focus-visible:outline-none"
                >
                  {parse(r).steps.map((s) => opName(s.op)).join(" + ")}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Recipe */}
        <section aria-labelledby="rc-recipe" className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 id="rc-recipe" className="label mb-0">
              {fmt(t.recipe, { n: steps.length })}
            </h3>
            {undo && (
              <Button size="sm" variant="ghost" onClick={restore}>
                {fmt(t.undoRemove, { op: opName(undo.step.op) })}
              </Button>
            )}
          </div>
          {unknown.length > 0 && <p className="text-sm text-semantic-warning">{fmt(t.unknownOps, { list: unknown.join(", ") })}</p>}
          {steps.length === 0 ? (
            <EmptyState
              compact
              title={t.emptyTitle}
              action={
                <Button size="sm" variant="secondary" onClick={() => loadPreset(PRESETS[1].id)}>
                  {c.trySample}
                </Button>
              }
            >
              {t.emptyBody}
            </EmptyState>
          ) : (
            <ol className="space-y-2" onDragLeave={() => setOver(null)}>
              {steps.map((s, i) => {
                const op = OP_BY_ID[s.op];
                const r = baked?.results[i];
                const err = r && "ok" in r && !r.ok ? r : null;
                return (
                  <li
                    key={i}
                    ref={(el) => {
                      stepRefs.current[i] = el;
                    }}
                    tabIndex={0}
                    aria-label={fmt(t.stepLabel, { n: i + 1, op: opName(s.op) })}
                    onKeyDown={(e) => onStepKey(e, i)}
                    draggable={armed === i}
                    onDragStart={(e) => {
                      setDrag(i);
                      e.dataTransfer.effectAllowed = "move";
                      e.dataTransfer.setData("text/plain", String(i));
                    }}
                    onDragEnd={() => {
                      setDrag(null);
                      setOver(null);
                      setArmed(null);
                    }}
                    onDragOver={(e) => {
                      if (drag == null) return;
                      e.preventDefault();
                      const rect = e.currentTarget.getBoundingClientRect();
                      setOver(e.clientY > rect.top + rect.height / 2 ? i + 1 : i);
                    }}
                    onDrop={(e) => onDrop(e, over ?? i)}
                    className={`relative rounded-xl border bg-surface-card p-2.5 shadow-xs outline-none focus-visible:shadow-focus ${err ? "border-semantic-error/50" : "border-border"} ${s.off ? "opacity-60" : ""} ${drag === i ? "opacity-40" : ""}`}
                  >
                    {over === i && drag != null && drag !== i && <span aria-hidden="true" className="absolute inset-x-2 -top-1.5 h-0.5 rounded bg-brand-primary" />}
                    {over === i + 1 && i === steps.length - 1 && drag != null && <span aria-hidden="true" className="absolute inset-x-2 -bottom-1.5 h-0.5 rounded bg-brand-primary" />}
                    <div className="flex items-center gap-1.5">
                      <span
                        aria-hidden="true"
                        className="hidden cursor-grab touch-none text-text-muted hover:text-text-primary active:cursor-grabbing sm:inline-flex"
                        onPointerDown={() => setArmed(i)}
                        onPointerUp={() => setArmed(null)}
                      >
                        <GripVertical size={16} />
                      </span>
                      <span className="w-5 shrink-0 text-center text-xs font-semibold tabular-nums text-text-tertiary">{i + 1}</span>
                      <span className="min-w-0 flex-1 truncate text-sm font-semibold text-text-primary">{opName(s.op)}</span>
                      {resultBadge(r, s.off)}
                      <IconButton size="sm" label={t.moveUp} disabled={i === 0} onClick={() => move(i, i - 1)}>
                        <ArrowUp aria-hidden="true" />
                      </IconButton>
                      <IconButton size="sm" label={t.moveDown} disabled={i === steps.length - 1} onClick={() => move(i, i + 1)}>
                        <ArrowDown aria-hidden="true" />
                      </IconButton>
                      <IconButton size="sm" label={s.off ? t.enable : t.disable} active={!!s.off} onClick={() => update(i, { off: !s.off })}>
                        {s.off ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
                      </IconButton>
                      <IconButton size="sm" variant="danger" label={t.remove} onClick={() => remove(i)}>
                        <X aria-hidden="true" />
                      </IconButton>
                    </div>
                    {op?.args?.length ? <div className="mt-2 flex flex-wrap items-end gap-x-3 gap-y-2 ps-7">{op.args.map((a) => argControl(i, s, a))}</div> : null}
                    {err && (
                      <p className="mt-2 ps-7 text-sm text-semantic-error" role="alert">
                        {t[`err_${err.code}`] ?? t.err_generic}
                        {err.detail && (
                          <span className="ms-1 font-mono text-xs text-text-secondary" dir="ltr">
                            ({err.detail})
                          </span>
                        )}
                      </p>
                    )}
                  </li>
                );
              })}
            </ol>
          )}
          <p className="text-xs text-text-tertiary">{t.keysHint}</p>
        </section>

        {/* Output */}
        <section aria-labelledby="rc-output" className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <h3 id="rc-output" className="label mb-0">
              {t.output}
            </h3>
            {isBytes && (
              <Badge size="xs" variant="info">
                {t.binary}
              </Badge>
            )}
          </div>
          {failed && "ok" in failed && !failed.ok ? (
            <p className="rounded-xl border border-semantic-error/40 bg-semantic-error/5 px-3 py-2 text-sm text-semantic-error" role="status">
              {fmt(t.failedAt, { n: (baked?.failedAt ?? 0) + 1, op: opName(steps[baked!.failedAt]?.op ?? "") })}
            </p>
          ) : (
            <pre
              dir="ltr"
              aria-live="polite"
              className="max-h-[28rem] min-h-[6rem] overflow-auto whitespace-pre-wrap break-all rounded-xl border border-border bg-surface-section px-3 py-2 font-mono text-sm text-text-primary"
            >
              {outText || <span className="text-text-muted">{t.outputEmpty}</span>}
            </pre>
          )}
          {isBytes && <p className="text-xs text-text-tertiary">{t.binaryNote}</p>}
          {out != null && (
            <MiniStats
              items={[
                [t.statChars, isBytes ? "-" : Array.from(out as string).length.toLocaleString()],
                [t.statBytes, outBytes.toLocaleString()],
                [t.statLines, isBytes ? "-" : (out as string).split("\n").length.toLocaleString()],
                [t.statTime, `${Math.max(0, Math.round(baked?.ms ?? 0))} ms`],
              ]}
            />
          )}
          <div className="flex flex-wrap items-center gap-2">
            <CopyButton text={outCopy} c={c} variant="primary" label={isBytes ? t.copyHex : undefined} />
            <DownloadButton data={out == null ? null : isBytes ? new Blob([out as BlobPart], { type: "application/octet-stream" }) : out} filename={isBytes ? "output.bin" : "output.txt"} c={c} />
            <Button size="sm" variant="secondary" disabled={out == null || isBytes} onClick={() => typeof out === "string" && setInput(out)}>
              {t.useAsInput}
            </Button>
            <Button size="sm" variant="ghost" className="gap-1.5" onClick={copyLink} disabled={!steps.length}>
              <LinkIcon size={15} aria-hidden="true" />
              {linkDone ? c.copied : t.copyLink}
            </Button>
            <Check label={input.length > MAX_URL_INPUT ? t.inputTooLong : t.includeInput} v={withInput && input.length <= MAX_URL_INPUT} set={setWithInput} disabled={!input || input.length > MAX_URL_INPUT} />
          </div>
          <p className="text-xs text-text-tertiary">{t.privacy}</p>
        </section>
      </div>
    </div>
  );
}
