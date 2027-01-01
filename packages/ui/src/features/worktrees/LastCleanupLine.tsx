import { RelativeTime } from "@/components/ui/relative-time";
import type { LastCleanup } from "./useWorktreeRules";
import { countWorktrees } from "./worktreeReview";

/** What the rules last removed, and when. */
export function LastCleanupLine({ last }: { last: LastCleanup }) {
  const names = last.removed.map((wt) => `${wt.project}: ${wt.branch}`);
  return (
    <p>
      Last removed{" "}
      <span title={names.join("\n")} className="text-foreground/85">
        {names.length === 1 ? names[0] : countWorktrees(names.length)}
      </span>
      , <RelativeTime at={last.at} />
    </p>
  );
}
