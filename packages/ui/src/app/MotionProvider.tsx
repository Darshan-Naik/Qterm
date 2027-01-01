import type { ReactNode } from "react";
import { MotionConfig, MotionGlobalConfig } from "motion/react";
import { useMotionLevel } from "@/lib/motion";

/**
 * Syncs Framer Motion's global MotionConfig with Settings → Appearance → Motion.
 * - full: full spring/transform animations
 * - reduced: opacity-only, snappy reduced motion
 * - off: everything lands at once, springs included
 */
export function MotionProvider({ children }: { children: ReactNode }) {
  const level = useMotionLevel();
  // Set while rendering, so what starts moving in this same pass knows.
  MotionGlobalConfig.instantAnimations = level === "off";
  const reducedMotion = level === "full" ? "never" : "always";
  return (
    <MotionConfig
      reducedMotion={reducedMotion}
      transition={level === "off" ? { duration: 0 } : undefined}
    >
      {children}
    </MotionConfig>
  );
}
