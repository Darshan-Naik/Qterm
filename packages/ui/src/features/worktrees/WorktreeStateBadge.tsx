import { cn } from "@/lib/utils";

const LOOKS: Record<string, { label: string; title: string; look: string }> = {
  merged: { label: "Merged", title: "All its work is in the default branch", look: "bg-status-success/15 text-status-success" },
  unchanged: { label: "Unchanged", title: "Nothing was ever committed in it", look: "bg-muted text-muted-foreground" },
  inactive: { label: "Unused", title: "Not used for a while", look: "bg-muted text-muted-foreground" },
  active: { label: "Active", title: "In use, or has work that isn't merged", look: "bg-primary/15 text-primary" },
};

/** What became of a worktree, in a word. */
export function WorktreeStateBadge({ state }: { state: string }) {
  const { label, title, look } = LOOKS[state] ?? LOOKS.active;
  return (
    <span title={title} className={cn("shrink-0 rounded px-1.5 py-0.5 text-micro font-medium", look)}>
      {label}
    </span>
  );
}
