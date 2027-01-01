import { cn } from "@/lib/utils";

/** The lines an edit added and removed, at the end of its row; a way to the file's diff where there is one. */
export function ToolLineStats({
  additions,
  deletions,
  onOpen,
}: {
  additions: number;
  deletions: number;
  onOpen?: () => void;
}) {
  if (additions === 0 && deletions === 0) return null;
  const counts = (
    <>
      {additions > 0 ? <span className="text-git-added">+{additions}</span> : null}
      {deletions > 0 ? <span className={cn("text-git-deleted", additions > 0 && "ml-1.5")}>−{deletions}</span> : null}
    </>
  );
  if (!onOpen) {
    return <span className="pointer-events-none shrink-0 font-mono text-xs tabular-nums">{counts}</span>;
  }
  return (
    <button
      type="button"
      onClick={onOpen}
      title="Open file diff"
      className="relative z-10 -mx-1 shrink-0 rounded px-1 py-0.5 font-mono text-xs tabular-nums transition-colors hover:bg-hover focus-ring"
    >
      {counts}
    </button>
  );
}
