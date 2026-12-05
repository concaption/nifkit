"use client";
// Opens the mail app for any <a data-mail> (see lib/mail.ts), building the address only at click time.
import { useEffect } from "react";
import { mailto } from "@/lib/mail";

export default function MailHandler() {
  useEffect(() => {
    const on = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.("a[data-mail]") as HTMLAnchorElement | null;
      if (!a) return;
      e.preventDefault();
      location.href = mailto(a.dataset.mail ?? "", a.dataset.mailBody ?? "");
    };
    document.addEventListener("click", on);
    return () => document.removeEventListener("click", on);
  }, []);
  return null;
}
