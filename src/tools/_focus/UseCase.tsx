"use client";
// Shared shell for the focus pack's sound pages: picks the page's starting mix once (unless something is
// already playing), then shows the full mixer. Sounds come from lib/focus/ambient.ts (synthesized + CC0 recordings).
import { useEffect, type ReactNode } from "react";
import Mixer from "@/components/start/focus/Mixer";
import { loadedAmbient } from "@/lib/focus/player";
import { getMix, setMix, type Levels, type SoundId } from "@/lib/focus/sounds";

export default function UseCase({ t, start, sounds, showPresets = false, defaultSleep, children, title }: { t: Record<string, string>; start?: Levels; sounds?: SoundId[]; showPresets?: boolean; defaultSleep?: number; children?: ReactNode; title?: string }) {
  useEffect(() => {
    if (!start || loadedAmbient()?.state.playing) return;
    const cur = getMix().levels;
    // Keep the user's own mix if it already uses this page's sounds.
    if (sounds && sounds.some((id) => (cur[id] ?? 0) > 0) && Object.keys(cur).every((k) => sounds.includes(k as SoundId))) return;
    setMix({ levels: start });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <div className="space-y-4">
      {t.intro && <p className="text-[14px] leading-6 text-text-secondary">{t.intro}</p>}
      <div className="panel">
        <Mixer s={t} sounds={sounds} showPresets={showPresets} defaultSleep={defaultSleep} title={title} />
      </div>
      {children}
    </div>
  );
}
