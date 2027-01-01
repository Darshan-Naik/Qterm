import { useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { fold } from "@/lib/motion";

const AT_ONCE = { duration: 0 };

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
 * simply is.
 */
export function Reveal({ open, children, className, animate = true }: RevealProps) {
  const transition = animate ? fold.transition : AT_ONCE;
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
          initial={fold.initial}
          animate={fold.animate}
          exit={fold.exit}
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
