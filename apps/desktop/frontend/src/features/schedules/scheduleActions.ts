import { toast } from "sonner";
import {
  CancelScheduleRun,
  DeleteSchedule,
  RunScheduleNow,
  SetScheduleArchived,
  SetScheduleEnabled,
} from "../../../wailsjs/go/main/App";
import { confirm } from "@/lib/confirm";
import { errorMessage } from "@/lib/errorMessage";
import { scheduleTabId } from "@/lib/workspaceTabs";
import { closeWorkspaceTab } from "@/lib/openWorkspaceTab";
import { invalidateSchedules } from "@/queries";
import type { Schedule } from "./types";

type Ref = Pick<Schedule, "id" | "name" | "enabled">;

async function attempt(run: () => Promise<unknown>, fallback: string): Promise<boolean> {
  try {
    await run();
    return true;
  } catch (e) {
    toast.error(errorMessage(e, fallback));
    return false;
  } finally {
    invalidateSchedules();
  }
}

/** Deletes without asking and closes its tab. Throws on failure. */
export async function deleteSchedule(id: string): Promise<void> {
  await DeleteSchedule(id);
  void closeWorkspaceTab(scheduleTabId(id));
}

/** What can be done to a schedule, the same from every list of them. */
export const scheduleActions = {
  runNow: (a: Ref) => attempt(() => RunScheduleNow(a.id), "Could not start the run"),
  stop: (a: Ref) => attempt(() => CancelScheduleRun(a.id), "Could not stop the run"),
  togglePaused: (a: Ref) => attempt(() => SetScheduleEnabled(a.id, !a.enabled), "Could not update schedule"),
  archive: (a: Ref) => attempt(() => SetScheduleArchived(a.id, true), "Could not archive schedule"),
  /** Back on the list, paused. */
  restore: (a: Ref) => attempt(() => SetScheduleArchived(a.id, false), "Could not restore schedule"),
  async remove(a: Ref): Promise<boolean> {
    const ok = await confirm({
      title: `Delete “${a.name}”?`,
      description: "Its run history goes too. Sessions it ran in are kept.",
      confirmLabel: "Delete",
      destructive: true,
    });
    return ok ? attempt(() => deleteSchedule(a.id), "Could not delete schedule") : false;
  },
};
