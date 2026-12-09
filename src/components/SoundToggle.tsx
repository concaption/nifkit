"use client";
// Header speaker button: interface sounds on or off (same setting as the theme popover and Settings).
import { Volume2, VolumeX } from "@/components/icons";
import { IconButton } from "@/components/ui/IconButton";
import { setSoundOn, useSoundOn } from "@/lib/ui-sound";

export default function SoundToggle({ onLabel, offLabel }: { onLabel: string; offLabel: string }) {
  const on = useSoundOn();
  return (
    <IconButton
      label={on ? offLabel : onLabel}
      title={on ? offLabel : onLabel}
      variant="secondary"
      aria-pressed={on}
      className="hidden sm:inline-grid"
      onClick={() => setSoundOn(!on)}
    >
      {on ? <Volume2 aria-hidden="true" /> : <VolumeX aria-hidden="true" />}
    </IconButton>
  );
}
