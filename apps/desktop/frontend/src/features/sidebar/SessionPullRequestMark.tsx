import { useEffect, type SyntheticEvent } from "react";
import { invalidateQuery } from "qortex-query-react";
import { WithTooltip } from "@/components/ui/tooltip";
import { isUnbound } from "@/lib/sessions";
import {
  onPullRequestsChanged,
  openPullRequest,
  PRStateIcon,
  useSessionPullRequest,
} from "@/features/pull-request";
import type { SessionInfo } from "@/store/ui";

const CHECKS_NOTE: Record<string, string> = {
  failing: " · checks failing",
  pending: " · checks running",
};

/** A small PR state mark for a session whose branch has a PR. Opens it in-app. */
export function SessionPullRequestMark({ session }: { session: SessionInfo }) {
  const enabled = !isUnbound(session.projectId) && !!session.cwd;
  const { data } = useSessionPullRequest(session.id, enabled);

  useEffect(() => {
    if (!enabled) return;
    return onPullRequestsChanged(() => invalidateQuery(["pr-session", session.id]));
  }, [enabled, session.id]);

  const pr = data?.pr;
  // A PR closed without merging is history, not something to point at.
  if (!enabled || !pr || pr.state === "closed") return null;

  const stop = (e: SyntheticEvent) => e.stopPropagation();
  const open = (e: SyntheticEvent) => {
    e.stopPropagation();
    e.preventDefault();
    void openPullRequest(session.projectId, pr.number, session.id);
  };

  return (
    <WithTooltip label={`#${pr.number} ${pr.title}${CHECKS_NOTE[pr.checks] ?? ""}`}>
      <span
        role="button"
        tabIndex={0}
        aria-label={`Pull request #${pr.number}`}
        onPointerDown={stop}
        onMouseDown={stop}
        onDoubleClick={stop}
        onClick={open}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") open(e);
          else e.stopPropagation();
        }}
        className="flex size-4 shrink-0 cursor-pointer items-center justify-center rounded hover:bg-sidebar-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
      >
        <PRStateIcon state={pr.state} className="size-3" />
      </span>
    </WithTooltip>
  );
}
