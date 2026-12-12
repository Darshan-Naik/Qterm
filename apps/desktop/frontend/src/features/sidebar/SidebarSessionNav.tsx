import { useEffect } from "react";
import { Archive, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { archiveSelectedSessions } from "@/lib/sessionArchive";
import { clearSessionSelection, selectSession } from "@/lib/sessionSelection";
import { focusSession } from "@/lib/sessions";
import { uiStore, useUI } from "@/store/ui";

/** Arrow-key walk + multi-select action strip for the sessions rail. */
export function SidebarSessionNav() {
  const selected = useUI((s) => s.selectedSessionIds);
  const focused = useUI((s) => s.focusedSessionId);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest("input, textarea, [contenteditable=true]")) return;
      if (e.key !== "ArrowDown" && e.key !== "ArrowUp" && e.key !== "Escape") return;

      const st = uiStore.get();
      if (e.key === "Escape") {
        if (st.selectedSessionIds.length) {
          e.preventDefault();
          clearSessionSelection();
        }
        return;
      }

      if (!st.sidebarOpen || st.appMode !== "workspace" || st.zenMode || st.editorOverlay) return;
      const sidebar = document.querySelector("[data-sidebar-sessions]");
      if (!sidebar) return;
      // Only handle arrow keys when focus is explicitly inside the sessions sidebar.
      if (!document.activeElement || !sidebar.contains(document.activeElement)) return;

      const rowEls = Array.from(sidebar.querySelectorAll<HTMLElement>("[data-session-row]"));
      const ids = rowEls.map((el) => el.dataset.sessionRow || "").filter(Boolean);
      if (ids.length === 0) return;

      e.preventDefault();
      const activeRowId =
        (document.activeElement.closest("[data-session-row]") as HTMLElement | null)?.dataset
          .sessionRow || null;
      const current =
        (activeRowId && ids.includes(activeRowId) ? activeRowId : null) ||
        (focused && ids.includes(focused) ? focused : ids[0]);
      const idx = ids.indexOf(current);
      const nextIdx =
        e.key === "ArrowDown"
          ? Math.min(ids.length - 1, Math.max(0, idx) + 1)
          : Math.max(0, Math.max(0, idx) - 1);
      const next = ids[nextIdx];
      if (!next) return;
      if (e.shiftKey) {
        selectSession(next, { rangeTo: current, additive: true });
      } else {
        selectSession(next);
      }
      void focusSession(next);
      const row = sidebar.querySelector(`[data-session-row="${next}"]`) as HTMLElement | null;
      row?.scrollIntoView({ block: "nearest" });
      const focusable = row?.querySelector('[role="button"]') as HTMLElement | null;
      focusable?.focus({ preventScroll: true });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [focused]);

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
