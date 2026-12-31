import { motion } from "motion/react";
import { Columns2, GitMerge, PanelTop, Rows2 } from "lucide-react";
import { useTabTitle } from "@/hooks/useTabTitle";
import { follow } from "@/lib/motion";
import { canMergeSessions, type DropEdge } from "@/lib/sessionDrag";
import { cn } from "@/lib/utils";
import { useUI } from "@/store/ui";

const PLACE: Record<DropEdge, string> = {
  center: "inset-1",
  left: "inset-y-1 left-1 w-1/2",
  right: "inset-y-1 right-1 w-1/2",
  top: "inset-x-1 top-1 h-1/2",
  bottom: "inset-x-1 bottom-1 h-1/2",
};
const ICON: Record<DropEdge, typeof Columns2> = {
  center: PanelTop,
  left: Columns2,
  right: Columns2,
  top: Rows2,
  bottom: Rows2,
};

function useNameOf(tabId: string): string {
  const session = useUI((s) => s.sessions.find((x) => x.id === tabId)?.name);
  const title = useTabTitle(tabId);
  return session || title || "Session";
}

/** Over a pane a tab or session is dragged onto: where it will go, and what it will do there. */
export function DropIndicator({ edge, dragged, target }: { edge: DropEdge; dragged: string; target: string }) {
  const name = useNameOf(dragged);
  const into = useNameOf(target);
  const merge = edge === "center" && canMergeSessions(dragged, target);
  // Back where it came from.
  const idle = edge === "center" && dragged === target;
  const Icon = merge ? GitMerge : ICON[edge];
  return (
    <div className="pointer-events-none absolute inset-0 z-20">
      <motion.div
        layout
        initial={{ opacity: 0, scale: 0.98 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ ...follow, opacity: { duration: 0.12 } }}
        className={cn("absolute rounded-md bg-primary/25 ring-1 ring-inset ring-primary/50", PLACE[edge])}
      />
      {/* Apart from what moves, whose scaling would squeeze the words. */}
      <div className={cn("absolute flex items-center justify-center p-3", PLACE[edge], idle && "hidden")}>
        <div className="flex min-w-0 items-center gap-2 rounded-lg border border-border bg-popover px-3 py-1.5 text-sm font-medium text-foreground shadow-menu">
          <Icon className="size-3.5 shrink-0 text-primary" />
          <span className="truncate">{merge ? `Merge “${name}” into “${into}”` : `Open “${name}” here`}</span>
        </div>
      </div>
    </div>
  );
}
