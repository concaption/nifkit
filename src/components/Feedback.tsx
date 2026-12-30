"use client";
// Footer "Feedback" button and dialog. Sends { kind, message, path, locale, tool } to /api/feedback,
// a small service on the server that posts it to a Slack channel (server/feedback/server.mjs). No token in the browser.
// When the build sets NEXT_PUBLIC_TURNSTILE_SITE_KEY, the dialog also runs a Cloudflare Turnstile check (loaded on open)
// and sends its token as `turnstile`. Without the key the form works exactly as before.
// The dialog itself (FeedbackDialog.tsx: form, Turnstile) is a separate chunk, fetched on hover or focus of the
// button and mounted on first open.
import { useRef, useState, type ComponentType } from "react";
import { MessageSquareText } from "@/components/icons";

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
  feedbackSend: string;
  feedbackThanks: string;
  feedbackThanksBody: string;
  feedbackError: string;
  feedbackRate: string;
  feedbackTool: string;
  feedbackToolTitle: string;
  feedbackCheck: string;
  feedbackCheckLoad: string;
  close: string;
};

export type Kind = "idea" | "bug" | "praise" | "other";

type DialogProps = { ui: FeedbackUi; locale: string; tool?: { slug: string; name: string }; open: boolean; startKind: Kind; onClose: () => void };
let chunk: Promise<ComponentType<DialogProps>> | null = null;
const loadDialog = () => {
  chunk ??= import("./FeedbackDialog").then((m) => m.default);
  chunk.catch(() => (chunk = null));
  return chunk;
};

/**
 * variant "footer": the button in the site footer. variant "tool": a quiet link under a tool, titled with its name.
 * variant "link": a plain text trigger styled by `className` (footer "Report a bug" / "Suggest a tool"), with its own
 * `label` and the dialog opening on `kind`.
 */
export default function Feedback({
  ui,
  locale,
  tool,
  variant = "footer",
  kind: startKind = "idea",
  label,
  className,
  children,
}: {
  ui: FeedbackUi;
  locale: string;
  tool?: { slug: string; name: string };
  variant?: "footer" | "tool" | "link";
  kind?: Kind;
  label?: string;
  className?: string;
  /** variant "link" only: richer content than a text label (the Contact page cards). */
  children?: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [Dialog, setDialog] = useState<ComponentType<DialogProps> | null>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const warm = () => void loadDialog().catch(() => {});

  return (
    <>
      <button
        ref={opener}
        type="button"
        onPointerEnter={warm}
        onFocus={warm}
        onClick={() => {
          loadDialog()
            .then((D) => {
              setDialog(() => D);
              setOpen(true);
            })
            .catch(() => {});
        }}
        aria-haspopup="dialog"
        className={
          variant === "link"
            ? className
            : variant === "tool"
            ? "inline-flex items-center gap-1.5 rounded-md text-[12px] font-medium text-text-secondary underline-offset-2 transition-colors hover:text-text-primary hover:underline focus-visible:shadow-focus focus-visible:outline-none touch:min-h-11"
            : "inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-surface-card px-2.5 text-xs font-medium text-text-primary shadow-xs transition-colors hover:border-border-hover focus-visible:shadow-focus focus-visible:outline-none"
        }
      >
        {variant !== "link" && <MessageSquareText size={14} aria-hidden="true" />}
        {children ?? label ?? (variant === "tool" ? ui.feedbackTool : ui.feedback)}
      </button>
      {Dialog && (
        <Dialog
          ui={ui}
          locale={locale}
          tool={tool}
          open={open}
          startKind={startKind}
          onClose={() => {
            setOpen(false);
            opener.current?.focus();
          }}
        />
      )}
    </>
  );
}
