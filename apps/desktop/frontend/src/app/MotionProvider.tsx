import type { ReactNode } from "react";
import { MotionConfig } from "motion/react";
import { useMotionLevel } from "@/lib/motion";

/**
 * Syncs Framer Motion's global MotionConfig with Settings → Appearance → Motion.
 * - full: full spring/transform animations
 * - reduced: opacity-only, snappy reduced motion
 * - off: instant zero-duration transitions
 */
export function MotionProvider({ children }: { children: ReactNode }) {
  const level = useMotionLevel();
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
