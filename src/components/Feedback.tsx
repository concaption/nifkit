"use client";
// Footer "Feedback" button and dialog. Sends { kind, message, email?, path, locale, tool } to /api/feedback,
// a small service on the server that posts it to a Slack channel (server/feedback/server.mjs). No token in the browser.
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { MessageSquareText, Close, CheckCircle } from "@/components/icons";
import { Segmented } from "@/components/ui/Segmented";
import { Textarea } from "@/components/ui/Textarea";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";

export type FeedbackUi = {
  feedback: string;
  feedbackTitle: string;
  feedbackIntro: string;
  feedbackKind: string;
  feedbackIdea: string;
  feedbackBug: string;
  feedbackPraise: string;
  feedbackOther: string;
  feedbackMessage: string;
  feedbackPlaceholder: string;
  feedbackEmail: string;
  feedbackEmailHint: string;
  feedbackSend: string;
  feedbackThanks: string;
  feedbackThanksBody: string;
  feedbackError: string;
  feedbackRate: string;
  feedbackTool: string;
  feedbackToolTitle: string;
  close: string;
};

type Kind = "idea" | "bug" | "praise" | "other";
type State = "idle" | "sending" | "sent" | "error" | "rate";

// Static export: the dev server has no /api, so local testing posts to the live endpoint (it allows localhost).
const ENDPOINT = process.env.NODE_ENV === "production" ? "/api/feedback" : "https://nifkit.com/api/feedback";

/** variant "footer": the button in the site footer. variant "tool": a quiet link under a tool, titled with its name. */
export default function Feedback({ ui, locale, tool, variant = "footer" }: { ui: FeedbackUi; locale: string; tool?: { slug: string; name: string }; variant?: "footer" | "tool" }) {
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<Kind>("idea");
  const [message, setMessage] = useState("");
  const [email, setEmail] = useState("");
  const [state, setState] = useState<State>("idle");
  const trap = useRef<HTMLInputElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const area = useRef<HTMLTextAreaElement>(null);

  const close = () => {
    setOpen(false);
    if (state === "sent") {
      setMessage("");
      setState("idle");
    }
    opener.current?.focus();
  };

  useEffect(() => {
    if (!open) return;
    area.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (message.trim().length < 3 || state === "sending") return;
    setState("sending");
    // On a tool page the footer button is about that tool too: /<locale>/<slug>/.
    const onTool = /^\/[a-z]{2,3}\/([a-z0-9-]+)\/$/.exec(location.pathname);
    try {
      const r = await fetch(ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind,
          message: message.trim(),
          email: email.trim(),
          path: location.pathname,
          locale,
          tool: tool?.name ?? (onTool ? document.title.split(" | ")[0] : ""),
          slug: tool?.slug ?? onTool?.[1] ?? "",
          website: trap.current?.value ?? "",
        }),
      });
      setState(r.ok ? "sent" : r.status === 429 ? "rate" : "error");
    } catch {
      setState("error");
    }
  }

  const kinds: { value: Kind; label: string }[] = [
    { value: "idea", label: ui.feedbackIdea },
    { value: "bug", label: ui.feedbackBug },
    { value: "praise", label: ui.feedbackPraise },
    { value: "other", label: ui.feedbackOther },
  ];

  return (
    <>
      <button
        ref={opener}
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        className={
          variant === "tool"
            ? "inline-flex items-center gap-1.5 rounded-md text-[12px] font-medium text-text-secondary underline-offset-2 transition-colors hover:text-text-primary hover:underline focus-visible:shadow-focus focus-visible:outline-none touch:min-h-11"
            : "inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-surface-card px-2.5 text-[12.5px] font-medium text-text-primary shadow-xs transition-colors hover:border-border-hover focus-visible:shadow-focus focus-visible:outline-none"
        }
      >
        <MessageSquareText size={14} aria-hidden="true" />
        {variant === "tool" ? ui.feedbackTool : ui.feedback}
      </button>
      {open &&
        createPortal(
          <div
            className="animate-fade-in fixed inset-0 z-50 flex items-end justify-center bg-black/40 backdrop-blur-[2px] sm:items-center sm:px-4"
            onMouseDown={(e) => e.target === e.currentTarget && close()}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="fb-title"
              className="animate-pop-in max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-t-2xl border border-border bg-surface-card p-5 shadow-2xl sm:rounded-2xl"
            >
              <div className="mb-1 flex items-start justify-between gap-3">
                <h2 id="fb-title" className="text-[17px] font-semibold text-text-primary">
                  {state === "sent" ? ui.feedbackThanks : tool ? ui.feedbackToolTitle.replace("{tool}", tool.name) : ui.feedbackTitle}
                </h2>
                <button
                  type="button"
                  onClick={close}
                  aria-label={ui.close}
                  className="-me-1.5 -mt-1 grid h-8 w-8 shrink-0 place-items-center rounded-lg text-text-secondary hover:bg-surface-section hover:text-text-primary focus-visible:shadow-focus focus-visible:outline-none"
                >
                  <Close size={16} aria-hidden="true" />
                </button>
              </div>
              {state === "sent" ? (
                <div className="flex flex-col items-center gap-3 py-6 text-center" aria-live="polite">
                  <CheckCircle size={40} className="text-semantic-success" aria-hidden="true" />
                  <p className="text-sm text-text-secondary">{ui.feedbackThanksBody}</p>
                  <Button variant="secondary" size="sm" onClick={close}>
                    {ui.close}
                  </Button>
                </div>
              ) : (
                <form onSubmit={submit} className="flex flex-col gap-4">
                  <p className="text-sm text-text-secondary">{ui.feedbackIntro}</p>
                  <Segmented value={kind} onChange={setKind} options={kinds} label={ui.feedbackKind} />
                  <Textarea
                    ref={area}
                    label={ui.feedbackMessage}
                    placeholder={ui.feedbackPlaceholder}
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    rows={5}
                    maxLength={2000}
                    required
                    minLength={3}
                  />
                  <div>
                    <Input
                      label={ui.feedbackEmail}
                      type="email"
                      dir="ltr"
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      maxLength={200}
                      aria-describedby="fb-email-hint"
                    />
                    <p id="fb-email-hint" className="mt-1 text-[12px] text-text-muted">
                      {ui.feedbackEmailHint}
                    </p>
                  </div>
                  {/* Honeypot for bots: hidden from people and screen readers. */}
                  <input ref={trap} name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" className="absolute -start-[9999px] h-px w-px opacity-0" />
                  <div aria-live="polite" className="empty:hidden">
                    {(state === "error" || state === "rate") && (
                      <p className="text-sm text-semantic-error-muted-foreground">{state === "rate" ? ui.feedbackRate : ui.feedbackError}</p>
                    )}
                  </div>
                  <Button type="submit" isLoading={state === "sending"} disabled={message.trim().length < 3}>
                    {ui.feedbackSend}
                  </Button>
                </form>
              )}
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
