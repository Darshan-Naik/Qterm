import { sessionStatusDetail, statusOfSession } from "@/features/sidebar/sidebarStatus";
import { cn } from "@/lib/utils";
import { backgroundDetail } from "@/lib/sessionStates";
import { useUI } from "@/store/ui";
import type { WorkspacePlace } from "./useWorkspacePlace";

const TONE = {
  waiting: "text-status-waiting",
  failed: "text-status-error",
  done: "text-status-success",
  working: "text-muted-foreground",
} as const;

/** Under a title: which project it is in, and what its agent is doing. */
export function PlaceLine({ place }: { place: WorkspacePlace }) {
  const id = place.session?.id ?? "";
  const anim = useUI((s) => s.paneAnimations[id]);
  const notice = useUI((s) => s.sessionNotices[id]);
  const failed = useUI((s) => !!s.sessionStates[id]?.failed);
  const background = useUI((s) => backgroundDetail(s.sessionStates[id]));
  const status = statusOfSession(anim, failed);
  const detail = sessionStatusDetail(anim, notice, { failed, background });
  // The first part of the trail, when the title is another.
  const where = place.segments.length > 1 ? place.segments[0].label : "";
  if (!where && !detail) return null;
  return (
    <span className="-mt-1 max-w-full truncate px-1.5 text-meta text-muted-foreground" aria-live="polite">
      {where}
      {where && detail ? " · " : null}
      {detail ? <span className={cn(status && TONE[status])}>{detail}</span> : null}
    </span>
  );
}
