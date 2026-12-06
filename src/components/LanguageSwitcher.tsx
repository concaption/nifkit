"use client";
import { usePathname, useRouter } from "next/navigation";
import { Select } from "@/components/ui/Select";
import { Languages } from "@/components/icons";
import { LOCALES, type Locale } from "@/lib/i18n";

export default function LanguageSwitcher({ locale, label }: { locale: Locale; label: string }) {
  const path = usePathname() || "/";
  const router = useRouter();
  return (
    <div className="shrink-0">
      <Select
        size="sm"
        className="h-9 rounded-xl touch:h-11"
        aria-label={label}
        leading={<Languages size={17} className="shrink-0 text-text-secondary" aria-hidden="true" />}
        shortLabel={(o) => o.value.toUpperCase()}
        value={locale}
        options={LOCALES.map((l) => ({ value: l.code, label: l.name }))}
        onChange={(code) => {
          const rest = path.split("/").slice(2).join("/");
          router.push(`/${code}/${rest}`);
        }}
      />
    </div>
  );
}
