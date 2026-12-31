import { AnimatePresence, motion } from "motion/react";
import { MOTION_DURATION_FAST, MOTION_EASE } from "@/lib/motion";
import { WorkspaceTopBar } from "./WorkspaceTopBar";
import { ZenTitleBar } from "./ZenTitleBar";

/** The window's top: one height for both bars, so zen mode fades in place and nothing below moves. */
export function TitleBarSlot({ zen }: { zen: boolean }) {
  return (
    <div className="relative h-[var(--titlebar-height)] shrink-0">
      <AnimatePresence initial={false}>
        <motion.div
          key={zen ? "zen" : "full"}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: MOTION_DURATION_FAST, ease: MOTION_EASE }}
          className="absolute inset-0"
        >
          {zen ? <ZenTitleBar /> : <WorkspaceTopBar />}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
