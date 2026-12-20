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
import { closeWorkspaceTab } from "@/lib/openWorkspaceTab";
import { automationTabId } from "@/lib/workspaceTabs";
import { invalidateAutomations } from "@/queries";
import type { Automation } from "./types";

type Target = Pick<Automation, "id" | "name">;

const fail = (fallback: string) => (e: unknown) => toast.error(errorMessage(e, fallback));

export function runAutomationNow(a: Target) {
  void RunAutomationNow(a.id)
    .then(() => invalidateAutomations())
    .catch(fail("Could not run automation"));
}

export function stopAutomationRun(a: Target) {
  void CancelAutomationRun(a.id)
    .then(() => invalidateAutomations())
    .catch(fail("Could not stop the run"));
}

export function setAutomationEnabled(a: Target, enabled: boolean) {
  void SetAutomationEnabled(a.id, enabled)
    .then(() => invalidateAutomations())
    .catch(fail(enabled ? "Could not resume automation" : "Could not pause automation"));
}

export function archiveAutomation(a: Target) {
  void SetAutomationArchived(a.id, true)
    .then(() => invalidateAutomations())
    .catch(fail("Could not archive automation"));
}

/** Deletes without asking and closes its tab. Throws on failure. */
export async function deleteAutomation(id: string) {
  await DeleteAutomation(id);
  void closeWorkspaceTab(automationTabId(id));
}

/** The row's "Delete": asks first. */
export async function requestDeleteAutomation(a: Target) {
  const ok = await confirm({
    title: `Delete "${a.name}"?`,
    description: "The automation and its run history will be removed.",
    confirmLabel: "Delete",
    destructive: true,
  });
  if (!ok) return;
  try {
    await deleteAutomation(a.id);
  } catch (e) {
    fail("Could not delete automation")(e);
  } finally {
    invalidateAutomations();
  }
}
