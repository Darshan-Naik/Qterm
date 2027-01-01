import { toast } from "sonner";
import { DeleteOrchestrator } from "../../../wailsjs/go/main/App";
import { deleteSchedule } from "@/features/schedules/scheduleActions";
import type { Schedule } from "@/features/schedules/types";
import { refreshOrchestrators, type OrchestratorItem } from "@/features/orchestrators/useOrchestrators";
import { confirm } from "@/lib/confirm";
import { errorMessage } from "@/lib/errorMessage";
import { deleteSessions } from "@/lib/sessionHistoryDelete";
import { invalidateSchedules } from "@/queries";
import type { SessionInfo } from "@/store/ui";
import { archiveCountLabel, archiveTotal, emptyArchiveTitle, type ArchiveCounts } from "./archiveEmpty";

export type ArchiveContents = {
  sessions: readonly SessionInfo[];
  orchestrators: readonly Pick<OrchestratorItem, "id">[];
  schedules: readonly Pick<Schedule, "id">[];
};

export function archiveCounts(items: ArchiveContents): ArchiveCounts {
  return {
    sessions: items.sessions.length,
    orchestrators: items.orchestrators.length,
    schedules: items.schedules.length,
  };
}

/**
 * Empties an archive (one project's part, or all of it) behind one prompt:
 * its sessions, orchestrators and schedules, each through its own delete. An orchestrator
 * goes through DeleteOrchestrator, which stops and releases its members first.
 */
export async function requestEmptyArchive(
  items: ArchiveContents,
  opts: { withHistory: boolean; scope?: string }
) {
  const counts = archiveCounts(items);
  if (archiveTotal(counts) === 0) return;
  const ok = await confirm({
    title: emptyArchiveTitle(counts, opts.scope),
    description:
      opts.withHistory && counts.sessions > 0
        ? "The agent's own records go too. This cannot be undone."
        : "This cannot be undone.",
    confirmLabel: "Delete",
    destructive: true,
  });
  if (!ok) return;

  const done: ArchiveCounts = { sessions: 0, orchestrators: 0, schedules: 0 };
  done.sessions = await deleteSessions(items.sessions, { archived: true, withHistory: opts.withHistory });

  for (const orchestrator of items.orchestrators) {
    try {
      await DeleteOrchestrator(orchestrator.id);
      done.orchestrators++;
    } catch (e) {
      toast.error(errorMessage(e, "Could not delete orchestrator"));
      break;
    }
  }
  if (items.orchestrators.length) void refreshOrchestrators();

  for (const schedule of items.schedules) {
    try {
      await deleteSchedule(schedule.id);
      done.schedules++;
    } catch (e) {
      toast.error(errorMessage(e, "Could not delete schedule"));
      break;
    }
  }
  if (items.schedules.length) invalidateSchedules();

  if (archiveTotal(done) > 0) toast.message(`Deleted ${archiveCountLabel(done)}`);
}
