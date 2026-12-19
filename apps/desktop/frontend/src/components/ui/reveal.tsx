import { useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { MOTION_FOLD, motionTransition } from "@/lib/motion";

export type RevealProps = {
  open: boolean;
  children: ReactNode;
  /**
   * On the content's own box, inside the part that folds: spacing put here
   * folds with it instead of jumping when it goes.
   */
  className?: string;
  /** False to open and shut at once: for content too big to move smoothly. */
  animate?: boolean;
};

/**
 * Content that folds open and shut with a height and fade reveal on the app's
 * curve. Closed, its children aren't mounted. It clips only while it moves, so
 * focus rings and shadows inside aren't cut once open, and what starts open
 * simply is. Reduced or off motion opens and shuts at once.
 */
export function Reveal({ open, children, className, animate = true }: RevealProps) {
  const transition = motionTransition(animate ? undefined : 0);
  // Clipped from the first frame of a change until it settles.
  const [clip, setClip] = useState(false);
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (transition.duration > 0) setClip(true);
  }
  return (
    <AnimatePresence initial={false}>
      {open ? (
        <motion.div
          key="reveal"
          initial={MOTION_FOLD.initial}
          animate={MOTION_FOLD.animate}
          exit={MOTION_FOLD.exit}
          transition={transition}
          style={clip ? { overflow: "hidden" } : undefined}
          onAnimationComplete={() => setClip(false)}
        >
          <div className={className}>{children}</div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
