import Link from "next/link";
import type { Locale } from "@/lib/i18n";
import type { Messages } from "@/lib/messages";
import { SITE } from "@/lib/site";
import PaletteTrigger from "./PaletteTrigger";
import { paletteUi } from "@/lib/palette-ui";
import { OfflineBadge } from "./OfflineNotice";
import LanguageSwitcher from "./LanguageSwitcher";
import ThemePicker from "./ThemePicker";
import SoundToggle from "./SoundToggle";
import MARK from "@/lib/brand-mark.json";
import { Settings } from "@/components/icons";

export default function Header({ locale, ui }: { locale: Locale; ui: Messages["ui"] }) {
  return (
    <header className="zen-hide sticky top-0 z-20 border-b border-border bg-surface-page/85 backdrop-blur">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
        <Link href={`/${locale}/`} className="flex shrink-0 items-center gap-2 font-semibold tracking-tight">
          <Logo />
          <span>{SITE.name}</span>
        </Link>
        <div className="flex items-center gap-2">
          <OfflineBadge label={ui.offlineBadge} tip={ui.offlineBadgeTip} />
          <PaletteTrigger locale={locale} ui={paletteUi(ui)} />
          <LanguageSwitcher locale={locale} label={ui.language} />
          <SoundToggle onLabel={ui.soundTurnOn} offLabel={ui.soundMute} />
          <ThemePicker
            ui={{ label: ui.lookTheme, mode: ui.setTheme, modes: { system: ui.themeSystem, light: ui.themeLight, dark: ui.themeDark }, style: ui.setStyle, font: ui.setFont, colour: ui.setPalette, monoNote: ui.styleMonoNote, sound: ui.setSound, palettes: ui.palettes, styles: ui.styles, fonts: ui.fonts }}
          />
          <Link
            href={`/${locale}/settings/`}
            aria-label={ui.settings}
            title={ui.settings}
            className="hidden h-9 w-9 flex-shrink-0 place-items-center rounded-xl border border-border bg-surface-card text-text-secondary shadow-xs transition-[background-color,color,border-color,transform] duration-150 hover:border-border-hover hover:text-text-primary focus-visible:shadow-focus focus-visible:outline-none active:scale-[0.96] active:bg-surface-section touch:h-11 touch:w-11 sm:inline-grid"
          >
            <Settings size={18} aria-hidden="true" />
          </Link>
        </div>
      </div>
    </header>
  );
}

/** The Nifkit mark; shapes live in src/lib/brand-mark.json. The shoulder follows the chosen palette. */
function Logo() {
  return (
    <svg width="22" height="22" viewBox={MARK.viewBox} aria-hidden="true">
      <path d={MARK.stem} className="fill-text-primary" />
      <path d={MARK.shoulder} className="fill-brand-primary" />
      <path d={MARK.leg} className="fill-text-primary" />
    </svg>
  );
}
