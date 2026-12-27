import { useEffect } from "react";
import { Archive, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { navRows, rowAt, rowStep } from "@/lib/navRows";
import { archiveSelectedSessions } from "@/lib/sessionArchive";
import { clearSessionSelection, selectSession } from "@/lib/sessionSelection";
import { uiStore, useUI } from "@/store/ui";

const sessionOf = (row: HTMLElement | undefined) => row?.closest<HTMLElement>("[data-session-row]")?.dataset.sessionRow;

/**
 * The keyboard in the sessions rail: the arrows, Home and End move through its
 * rows and Shift with an arrow selects sessions on the way. Also the actions
 * for the sessions selected.
 */
export function SidebarSessionNav() {
  const selected = useUI((s) => s.selectedSessionIds);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      const active = document.activeElement;
      const target = e.target as HTMLElement | null;
      // From the search box, Down goes to what it found; its other keys are its own.
      const fromSearch = e.key === "ArrowDown" && !!target?.closest("[data-sidebar-search]");
      if (!fromSearch && target?.closest("input, textarea, [contenteditable=true]")) return;
      if (e.key === "Escape") {
        if (uiStore.get().selectedSessionIds.length) {
          e.preventDefault();
          clearSessionSelection();
        }
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const list = document.querySelector<HTMLElement>("[data-sidebar-sessions]");
      if (!active || !list || !(fromSearch || list.contains(active))) return;

      const rows = navRows(list);
      const at = fromSearch ? -1 : rowAt(rows, active);
      const to = rowStep(e.key, at, rows.length);
      if (to === null) return;
      e.preventDefault();
      const next = rows[to];
      if (e.shiftKey) {
        const from = sessionOf(rows[at]);
        const id = sessionOf(next);
        if (id) selectSession(id, from ? { rangeTo: from, additive: true } : undefined);
      }
      next.focus({ preventScroll: true });
      next.scrollIntoView({ block: "nearest" });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  if (selected.length < 2) return null;

  return (
    <div className="sticky bottom-0 z-20 flex items-center gap-2 border-t border-sidebar-border/80 bg-sidebar px-3 py-2">
      <span className="min-w-0 flex-1 truncate text-[11px] text-muted-foreground">
        {selected.length} selected
      </span>
      <Button
        type="button"
        size="sm"
        variant="ghost"
        className="h-7 gap-1 px-2 text-[11px]"
        onClick={() => void archiveSelectedSessions()}
      >
        <Archive className="size-3.5" />
        Archive
      </Button>
      <Button
        type="button"
        size="icon"
        variant="ghost"
        className="size-7"
        title="Clear selection"
        aria-label="Clear selection"
        onClick={() => clearSessionSelection()}
      >
        <X className="size-3.5" />
      </Button>
    </div>
  );
}
