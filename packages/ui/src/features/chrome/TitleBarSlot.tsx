import { AnimatePresence, motion } from "motion/react";
import { quick } from "@/lib/motion";
import { NarrowTopBar } from "./NarrowTopBar";
import { WorkspaceTopBar } from "./WorkspaceTopBar";
import { ZenTitleBar } from "./ZenTitleBar";

const BARS = { full: WorkspaceTopBar, zen: ZenTitleBar, narrow: NarrowTopBar };

/** The window's top: one height for its bars, so zen mode fades in place and nothing below moves. */
export function TitleBarSlot({ look }: { look: keyof typeof BARS }) {
  const Bar = BARS[look];
  return (
    <div className="relative h-[var(--titlebar-height)] shrink-0">
      <AnimatePresence initial={false}>
        <motion.div
          key={look}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={quick}
          className="absolute inset-0"
        >
          <Bar />
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
