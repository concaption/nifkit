"use client";
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { Trash2 } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { CopyButton, Panel, Segmented, type ToolProps } from "./kit";
import { cn } from "@/lib/utils";
import { CalcError, evaluate, show, type Angle } from "./_utilities/expr";

// Angle mode, memory, Ans and history are remembered in this browser only.
const STORE = "nifkit:calc";
type Saved = { angle?: Angle; mem?: number; ans?: number; history?: { e: string; r: string }[] };
const editable = (el: Element | null) => !!el && (el.matches("input, textarea, select, [contenteditable=''], [contenteditable=true]") || !!el.closest("[role=dialog], [role=listbox], [role=menu]"));

type Key = { label: string; ins?: string; act?: "eq" | "ac" | "del" | "mc" | "mr" | "mplus" | "mminus" | "neg" | "second"; kind?: "num" | "op" | "fn" | "eq"; aria?: string };

export default function ScientificCalculator({ t, c }: ToolProps) {
  const [expr, setExpr] = useState("");
  const [angle, setAngle] = useState<Angle>("deg");
  const [ans, setAns] = useState(0);
  const [mem, setMem] = useState(0);
  const [history, setHistory] = useState<{ e: string; r: string }[]>([]);
  const [err, setErr] = useState("");
  const [last, setLast] = useState("");
  const [justEvaluated, setJustEvaluated] = useState(false);
  const [second, setSecond] = useState(false);
  const [touch, setTouch] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  // Where the caret goes after the next render (set by keypad presses), applied once React has written the value.
  const caret = useRef<number | null>(null);
  useLayoutEffect(() => {
    const el = input.current;
    if (!el || caret.current === null) return;
    const pos = caret.current;
    caret.current = null;
    el.focus({ preventScroll: true });
    el.setSelectionRange(pos, pos);
  });

  useEffect(() => {
    try {
      const v: Saved = JSON.parse(localStorage.getItem(STORE) || "{}");
      if (v.angle) setAngle(v.angle);
      if (typeof v.mem === "number") setMem(v.mem);
      if (typeof v.ans === "number") setAns(v.ans);
      if (Array.isArray(v.history)) setHistory(v.history.slice(0, 50));
    } catch {}
    const coarse = matchMedia("(pointer: coarse)").matches;
    setTouch(coarse);
    // On desktop the calculator is ready to type into; on phones the keypad is the keyboard.
    if (!coarse) input.current?.focus();
    setLoaded(true);
  }, []);
  useEffect(() => {
    if (!loaded) return;
    try {
      localStorage.setItem(STORE, JSON.stringify({ angle, mem, ans, history } satisfies Saved));
    } catch {}
  }, [loaded, angle, mem, ans, history]);

  let preview = "";
  try {
    if (expr.trim()) preview = show(evaluate(expr, { angle, ans }));
  } catch {}

  const value = (): number | null => {
    try {
      return evaluate(expr || "0", { angle, ans });
    } catch {
      return null;
    }
  };

  const msg = (e: unknown) => {
    const m = e instanceof CalcError ? e.message : "";
    if (/Division by zero/.test(m)) return t.divZero;
    if (/undefined/.test(m)) return t.undefinedVal;
    if (/Unknown name/.test(m)) return `${t.unknown} ${m.replace(/^Unknown name /, "")}`;
    return t.syntax;
  };

  const run = () => {
    if (!expr.trim()) return;
    try {
      const v = evaluate(expr, { angle, ans });
      const r = show(v);
      setHistory((h) => [{ e: expr, r }, ...h].slice(0, 50));
      setAns(v);
      setLast(expr);
      setExpr(r === "∞" || r === "-∞" || r === "NaN" ? "" : r);
      setErr(r === "NaN" ? t.undefinedVal : "");
      setJustEvaluated(true);
    } catch (e) {
      setErr(msg(e));
    }
  };

  const insert = (s: string) => {
    const el = input.current;
    // After "=", typing a digit starts fresh; an operator continues from the result.
    const fresh = justEvaluated && /^[\d.(]|^[a-z√π]/i.test(s) && s !== "e";
    const base = fresh ? "" : expr;
    const focused = !!el && document.activeElement === el;
    const start = fresh ? 0 : focused ? (el.selectionStart ?? base.length) : base.length;
    const end = fresh ? 0 : focused ? (el.selectionEnd ?? base.length) : base.length;
    const next = base.slice(0, start) + s + base.slice(end);
    setExpr(next);
    setErr("");
    setJustEvaluated(false);
    setLast("");
    caret.current = start + s.length;
  };

  const press = (k: Key) => {
    switch (k.act) {
      case "second":
        return setSecond((v) => !v);
      case "eq":
        return run();
      case "ac":
        return clear();
      case "del":
        setExpr((x) => x.slice(0, -1));
        setJustEvaluated(false);
        caret.current = Math.max(0, expr.length - 1);
        return;
      case "mc":
        return setMem(0);
      case "mr":
        return insert(show(mem));
      case "mplus":
      case "mminus": {
        const v = value();
        if (v === null) return setErr(t.syntax);
        setMem((m) => m + (k.act === "mplus" ? v : -v));
        return;
      }
      case "neg":
        setExpr((x) => (x.startsWith("-(") && x.endsWith(")") ? x.slice(2, -1) : x ? `-(${x})` : "-"));
        setJustEvaluated(false);
        return;
    }
    insert(k.ins ?? k.label);
    if (second && k.kind === "fn" && !["(", ")", "π", "e", "mod", "Ans", "xʸ"].includes(k.label)) setSecond(false);
  };

  const clear = () => {
    setExpr("");
    setErr("");
    setLast("");
  };
  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    // Right after a result, a digit or function starts a new calculation (an operator continues from it).
    if (justEvaluated && !e.ctrlKey && !e.metaKey && !e.altKey && e.key.length === 1 && /[\d.(a-zπ√]/i.test(e.key) && e.key !== "e") {
      e.preventDefault();
      return insert(e.key);
    }
    if (e.key === "Enter" || e.key === "=") {
      e.preventDefault();
      run();
    } else if (e.key === "Escape" && (expr || err)) {
      // Only claim Esc when there is something to clear, so an empty calculator lets Esc leave Zen mode.
      e.preventDefault();
      clear();
    }
  };

  // Typing anywhere on the page goes to the calculator (unless another field, menu or dialog has focus).
  const keyRef = useRef<(e: globalThis.KeyboardEvent) => void>(() => {});
  keyRef.current = (e) => {
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || editable(document.activeElement)) return;
    if (e.key === "Enter") {
      if ((document.activeElement as HTMLElement | null)?.closest("button, a")) return;
      e.preventDefault();
      return run();
    }
    if (e.key === "Escape") {
      if (expr || err) {
        e.preventDefault();
        clear();
      }
      return;
    }
    if (e.key === "Backspace") {
      e.preventDefault();
      setExpr((x) => x.slice(0, -1));
      setJustEvaluated(false);
      return;
    }
    if (e.key.length === 1 && /[\d.+\-*/^()%!a-zπ√,]/i.test(e.key)) {
      e.preventDefault();
      insert(e.key === "*" ? "×" : e.key === "/" ? "÷" : e.key);
    }
  };
  useEffect(() => {
    const h = (e: globalThis.KeyboardEvent) => keyRef.current(e);
    document.addEventListener("keydown", h);
    return () => document.removeEventListener("keydown", h);
  }, []);

  const fn = (label: string, ins = `${label}(`): Key => ({ label, ins, kind: "fn" });
  const nd = second;
  const keys: Key[] = [
    { label: "2nd", act: "second", kind: "fn", aria: t.second }, fn(nd ? "sinh" : "sin"), fn(nd ? "cosh" : "cos"), fn(nd ? "tanh" : "tan"), { label: "(", kind: "fn" },
    nd ? { label: "∛", ins: "cbrt(", kind: "fn", aria: t.cbrt } : { label: "√", ins: "√(", kind: "fn", aria: t.sqrt },
    nd ? fn("sinh⁻¹", "asinh(") : fn("sin⁻¹", "asin("), nd ? fn("cosh⁻¹", "acosh(") : fn("cos⁻¹", "acos("), nd ? fn("tanh⁻¹", "atanh(") : fn("tan⁻¹", "atan("), { label: ")", kind: "fn" },
    nd ? { label: "eˣ", ins: "exp(", kind: "fn", aria: t.expE } : fn("ln"), nd ? { label: "10ˣ", ins: "10^", kind: "fn", aria: t.tenPow } : fn("log"),
    nd ? { label: "x³", ins: "^3", kind: "fn", aria: t.cube } : { label: "x²", ins: "^2", kind: "fn", aria: t.square },
    { label: "xʸ", ins: "^", kind: "fn", aria: t.power }, nd ? { label: "ʸ√x", ins: "root(", kind: "fn", aria: t.nthRoot } : { label: "1/x", ins: "^(-1)", kind: "fn", aria: t.reciprocal },
    { label: "π", kind: "fn" }, nd ? { label: "EXP", ins: "e", kind: "fn", aria: t.exp } : { label: "e", kind: "fn" }, nd ? { label: "|x|", ins: "abs(", kind: "fn", aria: t.absolute } : { label: "n!", ins: "!", kind: "fn", aria: t.factorial }, { label: "mod", ins: " mod ", kind: "fn" }, { label: "Ans", kind: "fn" },
    { label: "7", kind: "num" }, { label: "8", kind: "num" }, { label: "9", kind: "num" }, { label: "÷", kind: "op" }, { label: "AC", act: "ac", kind: "op", aria: t.clearAll },
    { label: "4", kind: "num" }, { label: "5", kind: "num" }, { label: "6", kind: "num" }, { label: "×", kind: "op" }, { label: "⌫", act: "del", kind: "op", aria: t.backspace },
    { label: "1", kind: "num" }, { label: "2", kind: "num" }, { label: "3", kind: "num" }, { label: "−", kind: "op" }, { label: "%", kind: "op", aria: t.percent },
    { label: "±", act: "neg", kind: "num", aria: t.negate }, { label: "0", kind: "num" }, { label: ".", kind: "num" }, { label: "+", kind: "op" }, { label: "=", act: "eq", kind: "eq", aria: t.equals },
  ];

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,600px)_minmax(0,1fr)]">
      <Panel className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Segmented
            value={angle}
            onChange={setAngle}
            label={t.angle}
            options={[
              { value: "deg", label: "DEG" },
              { value: "rad", label: "RAD" },
            ]}
          />
          <div className="flex items-center gap-1.5 text-xs text-text-tertiary" dir="ltr">
            {mem !== 0 && <span className="rounded-md bg-surface-section px-1.5 py-0.5 font-medium text-text-secondary">M = {show(mem)}</span>}
            <CopyButton text={preview || expr} c={c} />
          </div>
        </div>
        <div className="rounded-xl border border-border bg-surface-section p-3" dir="ltr">
          <div className="min-h-5 truncate text-end font-mono text-[13px] text-text-tertiary" aria-hidden={!last}>
            {last && justEvaluated ? `${last} =` : ""}
          </div>
          <input
            ref={input}
            value={expr}
            onChange={(e) => {
              setExpr(e.target.value);
              setErr("");
              setJustEvaluated(false);
            }}
            onKeyDown={onKey}
            aria-label={t.expression}
            spellCheck={false}
            autoComplete="off"
            inputMode={touch ? "none" : "text"}
            placeholder="0"
            className="w-full bg-transparent text-end font-mono text-[30px] leading-10 text-text-primary placeholder:text-text-muted focus:outline-none"
          />
          <div className="mt-1 flex min-h-6 items-center justify-end gap-2 text-end font-mono text-sm" aria-live="polite">
            {err ? <span className="text-semantic-error">{err}</span> : preview && preview !== expr ? <span className="text-text-tertiary">= {preview}</span> : null}
          </div>
        </div>
        <div className="grid grid-cols-4 gap-1.5">
          {(["MC", "MR", "M+", "M−"] as const).map((m, i) => (
            <Button key={m} type="button" size="sm" variant="ghost" aria-label={[t.memClear, t.memRecall, t.memAdd, t.memSub][i]} onClick={() => press({ label: m, act: (["mc", "mr", "mplus", "mminus"] as const)[i] })}>
              {m}
            </Button>
          ))}
        </div>
        <div className="grid grid-cols-5 gap-1.5" dir="ltr">
          {keys.map((k, i) => (
            <Button
              key={i}
              type="button"
              aria-label={k.aria}
              variant={k.kind === "eq" ? "primary" : k.kind === "num" ? "secondary" : "ghost"}
              aria-pressed={k.act === "second" ? second : undefined}
              className={cn(
                "h-11 px-0 text-[15px] sm:h-12",
                k.kind === "fn" && "bg-surface-section text-[13px]",
                k.kind === "op" && "bg-surface-section font-semibold",
                k.act === "second" && second && "bg-brand-primary-light text-brand-primary-ink",
              )}
              onClick={() => press(k)}
            >
              {k.label}
            </Button>
          ))}
        </div>
        <p className="text-xs text-text-tertiary">{t.keyboardHint}</p>
      </Panel>
      <Panel className="space-y-2 lg:sticky lg:top-20">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-medium text-text-primary">{t.history}</h2>
          <IconButton label={t.clearHistory} variant="danger" disabled={!history.length} onClick={() => setHistory([])}>
            <Trash2 size={15} aria-hidden="true" />
          </IconButton>
        </div>
        {history.length ? (
          <ul className="max-h-[28rem] space-y-1 overflow-auto" dir="ltr">
            {history.map((h, i) => (
              <li key={i}>
                <button
                  type="button"
                  className="w-full rounded-lg px-2 py-1.5 text-end font-mono transition-colors hover:bg-surface-section focus-visible:shadow-focus focus-visible:outline-none"
                  onClick={() => {
                    setExpr(h.e);
                    setJustEvaluated(false);
                    setLast("");
                    input.current?.focus();
                  }}
                  title={t.reuse}
                >
                  <div className="truncate text-xs text-text-tertiary">{h.e}</div>
                  <div className="truncate text-sm text-text-primary">= {h.r}</div>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-text-tertiary">{t.noHistory}</p>
        )}
      </Panel>
    </div>
  );
}
