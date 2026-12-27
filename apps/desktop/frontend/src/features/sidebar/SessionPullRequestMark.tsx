import { useEffect, useRef, useState, type SyntheticEvent } from "react";
import { invalidateQuery } from "qortex-query-react";
import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover";
import { isUnbound } from "@/lib/sessions";
import {
  onPullRequestsChanged,
  openPullRequest,
  PRStateIcon,
  useSessionPullRequest,
  useSessionPullRequests,
} from "@/features/pull-request";
import type { SessionInfo } from "@/store/ui";
import { SessionPullRequestList } from "./SessionPullRequestList";

/** Long enough to pass over the mark without opening the list, and to cross to the list without closing it. */
const HOVER_MS = 150;

/**
 * A small PR state mark for a session whose branch has a PR. A click opens it
 * in-app; hovering lists every PR the session raised.
 */
export function SessionPullRequestMark({ session }: { session: SessionInfo }) {
  const enabled = !isUnbound(session.projectId) && !!session.cwd;
  const { data } = useSessionPullRequest(session.id, enabled);
  const [open, setOpen] = useState(false);
  const timer = useRef(0);
  const { data: all } = useSessionPullRequests(session.id, enabled && open);

  useEffect(() => {
    if (!enabled) return;
    return onPullRequestsChanged(() => invalidateQuery(["pr-session", session.id]));
  }, [enabled, session.id]);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const pr = data?.pr;
  // A PR closed without merging is history, not something to point at.
  if (!enabled || !pr || pr.state === "closed") return null;

  const hover = (next: boolean) => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setOpen(next), HOVER_MS);
  };
  const show = (number: number) => {
    window.clearTimeout(timer.current);
    setOpen(false);
    void openPullRequest(session.projectId, number, session.id);
  };
  // The list is drawn elsewhere, but its events still bubble to the row.
  const stop = (e: SyntheticEvent) => e.stopPropagation();
  const keep = { onPointerDown: stop, onMouseDown: stop, onDoubleClick: stop, onContextMenu: stop };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverAnchor asChild>
        <span
          role="button"
          tabIndex={0}
          aria-label={`Pull request #${pr.number}`}
          {...keep}
          onPointerEnter={() => hover(true)}
          onPointerLeave={() => hover(false)}
          onClick={(e) => {
            stop(e);
            e.preventDefault();
            show(pr.number);
          }}
          onKeyDown={(e) => {
            // The arrows are the list's.
            if (e.key !== "Enter" && e.key !== " ") return;
            stop(e);
            e.preventDefault();
            show(pr.number);
          }}
          className="flex size-4 shrink-0 cursor-pointer items-center justify-center rounded hover:bg-sidebar-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
        >
          <PRStateIcon state={pr.state} className="size-3" />
        </span>
      </PopoverAnchor>
      <PopoverContent
        side="bottom"
        align="start"
        className="w-72"
        // Only looked at: the keyboard stays where the user is typing.
        onOpenAutoFocus={(e) => e.preventDefault()}
        onCloseAutoFocus={(e) => e.preventDefault()}
        {...keep}
        onClick={stop}
        onPointerEnter={() => hover(true)}
        onPointerLeave={() => hover(false)}
      >
        <SessionPullRequestList
          pulls={[pr, ...(all?.others ?? []).filter((other) => other.number !== pr.number)]}
          onOpen={show}
        />
      </PopoverContent>
    </Popover>
  );
}
