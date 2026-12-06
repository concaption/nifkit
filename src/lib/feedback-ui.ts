import type { FeedbackUi } from "@/components/Feedback";

const KEYS = [
  "feedback", "feedbackTitle", "feedbackIntro", "feedbackKind", "feedbackIdea", "feedbackBug", "feedbackPraise", "feedbackOther",
  "feedbackMessage", "feedbackPlaceholder", "feedbackEmail", "feedbackEmailHint", "feedbackSend", "feedbackThanks",
  "feedbackThanksBody", "feedbackError", "feedbackRate", "feedbackTool", "feedbackToolTitle", "feedbackCheck", "feedbackCheckLoad", "close",
] as const;

/** Picks the Feedback dialog strings out of a locale's `ui` messages. */
export function feedbackUi(ui: Record<string, string>): FeedbackUi {
  return Object.fromEntries(KEYS.map((k) => [k, ui[k]])) as FeedbackUi;
}
