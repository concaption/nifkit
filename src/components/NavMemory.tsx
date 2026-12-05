"use client";
// Remembers the language in use ("nifkit:lang"), so the root page opens Nifkit in it, and, only when a launch
// setting asks for "Last page visited", the last page ("nifkit:last"). Renders nothing.
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { LANG_KEY, LAST_KEY, needsLastPage } from "@/lib/start";

const SKIP = /^\/[a-z]{2,3}\/(start|settings|offline)\/?$/;

export default function NavMemory({ locale }: { locale: string }) {
  const path = usePathname() || "";
  useEffect(() => {
    try {
      if (localStorage.getItem(LANG_KEY) !== locale) localStorage.setItem(LANG_KEY, locale);
      if (needsLastPage() && path.startsWith(`/${locale}/`) && !SKIP.test(path)) localStorage.setItem(LAST_KEY, path.endsWith("/") ? path : path + "/");
    } catch {}
  }, [locale, path]);
  return null;
}
