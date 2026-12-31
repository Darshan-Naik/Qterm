import { useEffect } from "react";
import { Archive, Trash2, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { IconButton } from "@/components/ui/icon-button";
import { fold } from "@/lib/motion";
import { archiveSessions } from "@/lib/sessionArchive";
import { requestBulkDelete } from "@/lib/sessionHistoryDelete";
import { clearSelection, pruneSelection, selectedSessionCount, selectedSessions } from "@/lib/sessionSelection";
import { useUI } from "@/store/ui";

const ACTION_CLASS =
  "focus-ring flex h-6 items-center gap-1 rounded-md px-2 text-xs transition-colors";

/** The foot of the sidebar while two or more rows are selected: how many, and what to do with them. */
export function SelectionBar() {
  const count = useUI(selectedSessionCount);
  const archived = useUI((s) => s.selection.scope === "archived");
  const any = useUI((s) => s.selection.ids.length > 0);

  // Rows a search, a fold or another grouping takes away leave the selection.
  useEffect(() => {
    const list = document.querySelector("[data-sidebar-root]");
    if (!any || !list) return;
    let raf = 0;
    const look = () => {
      raf ||= requestAnimationFrame(() => {
        raf = 0;
        pruneSelection();
      });
    };
    const observer = new MutationObserver(look);
    observer.observe(list, { childList: true, subtree: true, attributes: true, attributeFilter: ["data-managed"] });
    // Escape drops it from anywhere, and still goes on to whatever has the focus.
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") clearSelection();
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
      window.removeEventListener("keydown", onKeyDown, true);
    };
  }, [any]);

  return (
    <AnimatePresence initial={false}>
      {count >= 2 ? (
        <motion.div key="bar" {...fold} className="shrink-0 overflow-hidden">
          <div className="flex items-center gap-1 border-t border-border/60 px-3 py-1.5 text-xs">
            <span className="min-w-0 flex-1 truncate tabular-nums text-muted-foreground">
              {count} {archived ? "archived " : ""}selected
            </span>
            {archived ? null : (
              <button
                type="button"
                className={`${ACTION_CLASS} text-muted-foreground hover:bg-hover hover:text-foreground`}
                onClick={() => void archiveSessions(selectedSessions()).then(clearSelection)}
              >
                <Archive className="size-3" /> Archive
              </button>
            )}
            <button
              type="button"
              className={`${ACTION_CLASS} text-destructive hover:bg-destructive/15`}
              onClick={() =>
                void requestBulkDelete(selectedSessions(), { archived, withHistory: false }).then(clearSelection)
              }
            >
              <Trash2 className="size-3" /> Delete
            </button>
            <IconButton label="Clear selection (Esc)" onClick={clearSelection}>
              <X />
            </IconButton>
          </div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
