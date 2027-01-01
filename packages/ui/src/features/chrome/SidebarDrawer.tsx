import { useEffect, useRef } from "react";
import { AnimatePresence, motion } from "motion/react";
import { toggleToolsSidebar } from "@/features/sidebar/toolsToggle";
import { quick } from "@/lib/motion";
import { isTouch } from "@/lib/narrow";
import type { Side } from "@/lib/sidebarRoom";
import { toggleLeftSidebar } from "@/lib/sidebars";
import { useUI } from "@/store/ui";

const REGION: Record<Side, string> = { left: '[data-region="left-sidebar"]', right: '[data-region="right-sidebar"]' };
const FOCUSABLE =
  'button:not([disabled]):not([tabindex="-1"]),input:not([disabled]),[href],[tabindex]:not([tabindex="-1"])';
/** What closes on Escape before the sidebar does. */
const ABOVE = '[role="dialog"],[role="alertdialog"],[role="menu"],[role="listbox"],[data-hotkey-recording]';

const putAway = (side: Side) => (side === "left" ? toggleLeftSidebar() : toggleToolsSidebar());

/** What goes with a sidebar lying over a narrow window: the dimming behind it, Escape, and the focus. */
export function SidebarDrawer() {
  const side = useUI((s): Side | null =>
    s.sidebars.left === "drawer" ? "left" : s.sidebars.right === "drawer" ? "right" : null
  );
  const cameFrom = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!side) return;
    const drawer = () => document.querySelector<HTMLElement>(REGION[side]);
    const before = document.activeElement;
    if (before instanceof HTMLElement && !drawer()?.contains(before)) cameFrom.current = before;
    const raf = requestAnimationFrame(() => {
      const el = drawer();
      // Nothing is typed there under a finger, and the ring would only be in the way.
      if (el && !isTouch() && !el.contains(document.activeElement)) el.querySelector<HTMLElement>(FOCUSABLE)?.focus();
    });
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented || document.querySelector(ABOVE)) return;
      e.preventDefault();
      putAway(side);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("keydown", onKeyDown);
      const back = cameFrom.current;
      cameFrom.current = null;
      if (back?.isConnected && !back.closest("[inert]")) back.focus();
    };
  }, [side]);

  return (
    <AnimatePresence initial={false}>
      {side ? (
        <motion.div
          key="scrim"
          aria-hidden
          data-sidebar-drawer={side}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={quick}
          className="absolute inset-0 z-30 bg-scrim narrow:top-[calc(-1*var(--titlebar-height))]"
          onClick={() => putAway(side)}
        />
      ) : null}
    </AnimatePresence>
  );
}
