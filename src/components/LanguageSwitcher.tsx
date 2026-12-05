"use client";
import { usePathname, useRouter } from "next/navigation";
import { Select } from "@/components/ui/Select";
import { LOCALES, type Locale } from "@/lib/i18n";

export default function LanguageSwitcher({ locale, label }: { locale: Locale; label: string }) {
  const path = usePathname() || "/";
  const router = useRouter();
  return (
    <div className="w-[132px]">
      <Select
        size="sm"
        aria-label={label}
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
