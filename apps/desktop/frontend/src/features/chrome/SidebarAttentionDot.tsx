import { useMemo } from "react";
import { useOrchestratorsData } from "@/features/orchestrators";
import { sessionsThatNeedYou, type NeedsInput } from "@/lib/nextNeedsYou";
import { cn } from "@/lib/utils";
import { useUI } from "@/store/ui";
import { useBotSpace } from "@/hooks/useBotSpace";

/**
 * On the sidebar's button while the sidebar is away: something in it wants the
 * user (amber), or is done and not looked at (green). Mounted only then, so the
 * title bar follows no session while the sidebar shows them itself.
 */
export function SidebarAttentionDot() {
  const { sessions, bots, jobs } = useBotSpace();
  const { orchestrators } = useOrchestratorsData();
  const states = useUI((s) => s.sessionStates);
  const activityAt = useUI((s) => s.sessionActivityAt);
  const focusedId = useUI((s) => s.focusedSessionId);
  const needs = useMemo(
    () =>
      sessionsThatNeedYou({ sessions, states, activityAt, orchestrators, bots, jobs: jobs as NeedsInput["jobs"] }).filter(
        (need) => need.sessionId !== focusedId
      ),
    [sessions, states, activityAt, orchestrators, bots, jobs, focusedId]
  );
  if (needs.length === 0) return null;

  const waiting = needs.filter((need) => need.tier === "needs-you");
  const of = waiting.length > 0 ? waiting : needs;
  const names = of.slice(0, 2).map((need) => sessions.find((s) => s.id === need.sessionId)?.name ?? "Session");
  const more = of.length > names.length ? ` +${of.length - names.length}` : "";
  const label = `${of.length} ${waiting.length > 0 ? "waiting" : "ready"}: ${names.join(", ")}${more}`;
  return (
    <span
      role="img"
      aria-label={label}
      title={label}
      className={cn(
        "absolute right-1 top-1 size-1.5 rounded-full ring-2 ring-titlebar",
        waiting.length > 0 ? "bg-[var(--color-status-waiting)]" : "bg-[var(--color-status-success)]"
      )}
    />
  );
}
