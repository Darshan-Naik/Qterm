import { useEffect } from "react";
import { navRows, rowAt, rowStep } from "@/lib/navRows";
import { selectBetween } from "@/lib/sessionSelection";

const rowOf = (el: Element) => el.closest<HTMLElement>("[data-session-row]");

/** What folds the row the keyboard is on: the row itself, or the triangle beside it. */
function foldOf(row: HTMLElement): HTMLElement | null {
  if (row.hasAttribute("aria-expanded")) return row;
  return row.parentElement?.querySelector<HTMLElement>(":scope > [aria-expanded]") ?? null;
}

/**
 * The keyboard in the sidebar: up, down, Home and End go through its rows, left
 * and right fold and unfold the one it is on, and Shift with an arrow selects
 * sessions on the way. Nothing opens until Return.
 */
export function SidebarKeys() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      const list = target?.closest<HTMLElement>("[data-sidebar-root]");
      if (!target || !list) return;
      // From the search box, Down goes to what it found; its other keys are its own.
      const fromSearch = e.key === "ArrowDown" && !!target.closest("[data-sidebar-search]");
      if (!fromSearch && target.closest("input, textarea, [contenteditable=true]")) return;

      const rows = navRows(list);
      const at = fromSearch ? -1 : rowAt(rows, target);
      if ((e.key === "ArrowRight" || e.key === "ArrowLeft") && rows[at]) {
        const fold = foldOf(rows[at]);
        if (!fold || (fold.getAttribute("aria-expanded") === "true") === (e.key === "ArrowRight")) return;
        e.preventDefault();
        fold.click();
        return;
      }
      const to = rowStep(e.key, at, rows.length);
      if (to === null) return;
      e.preventDefault();
      const next = rows[to];
      const row = rowOf(next);
      if (e.shiftKey && row && !row.hasAttribute("data-managed")) {
        selectBetween(rows[at] && rowOf(rows[at])?.dataset.sessionRow, row.dataset.sessionRow!);
      }
      next.focus({ preventScroll: true });
      next.scrollIntoView({ block: "nearest" });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  return null;
}
