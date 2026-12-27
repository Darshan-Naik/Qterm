import { GitPullRequest } from "lucide-react";
import { WithTooltip } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { openPullRequests } from "@/features/pull-request/openPullRequest";
import { usePullRequestLookup } from "@/features/pull-request/queries";

/** Opens the branch's pull request, or the panel to create one. */
export function ReviewPrButton({ projectId, path }: { projectId: string; path: string }) {
  const lookup = usePullRequestLookup(path, true).data;
  if (!lookup?.available) return null;
  const pr = lookup.pr && (lookup.pr.state === "open" || lookup.pr.state === "draft") ? lookup.pr : null;
  return (
    <WithTooltip label={pr ? pr.title : "Create a pull request"}>
      <button
        type="button"
        onClick={() => openPullRequests(projectId, path)}
        className={cn(
          "flex h-6 shrink-0 cursor-pointer items-center gap-1 rounded-md px-2 text-[11px]",
          pr ? "text-foreground hover:bg-accent" : "bg-primary font-medium text-primary-foreground hover:bg-primary/90"
        )}
      >
        <GitPullRequest className="size-3.5" />
        {pr ? `PR #${pr.number}` : "Create PR"}
      </button>
    </WithTooltip>
  );
}
