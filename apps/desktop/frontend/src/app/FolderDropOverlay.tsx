import { useEffect, useState } from "react";
import { FolderPlus } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { MOTION_FADE, motionTransition, MOTION_DURATION_FAST } from "@/lib/motion";
import { EventsOn } from "../../wailsjs/runtime/runtime";

/**
 * Says what dropping the folders being dragged over the window does. Gone over
 * what takes them itself (a prompt box, a terminal, the files list): the
 * runtime marks the drop target under the pointer, the page being the last one.
 */
export function FolderDropOverlay() {
  const [over, setOver] = useState(false);
  useEffect(() => EventsOn("app:folders-over", (on: boolean) => setOver(on === true)), []);
  return (
    <AnimatePresence>
      {over ? (
        <motion.div
          {...MOTION_FADE}
          transition={motionTransition(MOTION_DURATION_FAST)}
          aria-hidden
          className="pointer-events-none fixed inset-3 z-50 flex items-center justify-center rounded-2xl border-2 border-dashed border-primary/55 bg-background/85 [html:not(.file-drop-target-active)_&]:invisible"
        >
          <div className="flex items-center gap-2.5 rounded-xl border border-border bg-card px-5 py-3.5 text-sm font-medium text-foreground shadow-dialog">
            <FolderPlus className="size-4 text-primary" />
            Drop folder to add project
          </div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
