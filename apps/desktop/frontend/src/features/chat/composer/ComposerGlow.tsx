import type { ReactNode } from "react";
import { BorderBeam } from "border-beam";
import { VoiceBeam } from "voice-glow";
import { getDictationLevel } from "@/features/dictation";
import { isDarkTheme, useUI } from "@/store/ui";

type ComposerGlowProps = {
  /** The agent is mid-turn or paused on a decision. */
  busy: boolean;
  /** Paused on a decision: the turn is the user's. */
  waiting: boolean;
  /** Dictation is headed for this box. */
  dictating: boolean;
  /** Matches the box's rounding (rounded-2xl). */
  radius: number;
  children: ReactNode;
};

/**
 * The box's light. Mid-turn it breathes inside the border; paused on an
 * approval it blooms outward. While dictating, a glow rises from the bottom
 * edge with the voice. Both stay mounted and are only switched on: wrapping
 * the box on demand would remount the textarea and drop its focus.
 */
export function ComposerGlow({ busy, waiting, dictating, radius, children }: ComposerGlowProps) {
  const theme = useUI((s) => s.theme);
  const glowOn = useUI((s) => s.composerGlow);
  const beamTheme = isDarkTheme(theme) ? "dark" : "light";
  return (
    <VoiceBeam active={dictating} level={getDictationLevel} borderRadius={radius} theme={beamTheme}>
      <BorderBeam
        size={waiting ? "pulse-outside" : "pulse-inner"}
        colorVariant="colorful"
        strength={0.7}
        active={busy && glowOn}
        borderRadius={radius}
        theme={beamTheme}
      >
        {children}
      </BorderBeam>
    </VoiceBeam>
  );
}
