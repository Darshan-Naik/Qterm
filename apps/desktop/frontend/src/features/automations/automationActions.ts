import { toast } from "sonner";
import {
  CancelAutomationRun,
  DeleteAutomation,
  RunAutomationNow,
  SetAutomationArchived,
  SetAutomationEnabled,
} from "../../../wailsjs/go/main/App";
import { confirm } from "@/lib/confirm";
import { errorMessage } from "@/lib/errorMessage";
import { invalidateAutomations } from "@/queries";
import type { Automation } from "./types";

type Ref = Pick<Automation, "id" | "name" | "enabled">;

async function attempt(run: () => Promise<unknown>, fallback: string): Promise<boolean> {
  try {
    await run();
    return true;
  } catch (e) {
    toast.error(errorMessage(e, fallback));
    return false;
  } finally {
    invalidateAutomations();
  }
}

/** What can be done to an automation, the same from every list of them. */
export const automationActions = {
  runNow: (a: Ref) => attempt(() => RunAutomationNow(a.id), "Could not start the run"),
  stop: (a: Ref) => attempt(() => CancelAutomationRun(a.id), "Could not stop the run"),
  togglePaused: (a: Ref) => attempt(() => SetAutomationEnabled(a.id, !a.enabled), "Could not update automation"),
  archive: (a: Ref) => attempt(() => SetAutomationArchived(a.id, true), "Could not archive automation"),
  async remove(a: Ref): Promise<boolean> {
    const ok = await confirm({
      title: `Delete “${a.name}”?`,
      description: "The automation and its run history will be removed.",
      confirmLabel: "Delete",
      destructive: true,
    });
    return ok ? attempt(() => DeleteAutomation(a.id), "Could not delete automation") : false;
  },
};
