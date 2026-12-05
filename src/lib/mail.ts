// Email links that never put the address in the HTML. Render <a {...mailLink(locale, subject, body)}>;
// components/MailHandler.tsx turns the click into a mailto. Without JS the link opens the Contact page.
import { SITE } from "./site";

export const mailAddress = () => `${SITE.mail[0]}@${SITE.mail[1]}.${SITE.mail[2]}`;

/** Props for an <a>: a Contact page fallback plus the subject and body for the mailto. */
export function mailLink(locale: string, subject = "", body = "") {
  return { href: `/${locale}/contact/`, "data-mail": subject, ...(body ? { "data-mail-body": body } : {}) };
}

/** Spaces as %20, not +, so every mail app reads them. */
export function mailto(subject = "", body = "") {
  const q = [subject && `subject=${encodeURIComponent(subject)}`, body && `body=${encodeURIComponent(body)}`].filter(Boolean).join("&");
  return `mailto:${mailAddress()}${q ? `?${q}` : ""}`;
}
