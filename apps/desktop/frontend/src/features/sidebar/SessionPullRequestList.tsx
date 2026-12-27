import { PRStateIcon, type PullRequestSummary } from "@/features/pull-request";

/** The pull requests a session raised, each a row that opens it. */
export function SessionPullRequestList({
  pulls,
  onOpen,
}: {
  pulls: PullRequestSummary[];
  onOpen: (number: number) => void;
}) {
  return (
    <div className="max-h-72 overflow-y-auto p-1">
      <div className="px-2 py-1 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
        {pulls.length === 1 ? "Pull request" : "Pull requests"} from this session
      </div>
      <ul>
        {pulls.map((pr) => (
          <li key={pr.number}>
            <button
              type="button"
              title={pr.title || undefined}
              onClick={() => onOpen(pr.number)}
              className="flex w-full cursor-pointer items-center gap-1.5 rounded-md px-2 py-1 text-left text-[12px] hover:bg-accent focus-visible:bg-accent focus-visible:outline-none"
            >
              <PRStateIcon state={pr.state} className="size-3.5" />
              <span className="shrink-0 tabular-nums text-muted-foreground">#{pr.number}</span>
              <span className="min-w-0 flex-1 truncate">{pr.title || "Pull request"}</span>
              {pr.checks === "failing" ? (
                <span className="shrink-0 text-[10.5px] text-destructive">checks failing</span>
              ) : pr.checks === "pending" ? (
                <span className="shrink-0 text-[10.5px] text-muted-foreground">checks running</span>
              ) : null}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
