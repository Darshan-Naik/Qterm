import { readDeviceRecord, writeDeviceJSON } from "@/lib/deviceStore";
import { readOrchestratorLayout, type OrchestratorViewLayout } from "./paneLayout";

const KEY = "qterm:orchestrator-view-layout";

/** The view's panes as they were left (per device). */
export function loadOrchestratorViewLayout(): OrchestratorViewLayout {
  return readOrchestratorLayout(readDeviceRecord<unknown>(KEY));
}

export function saveOrchestratorViewLayout(layout: OrchestratorViewLayout) {
  writeDeviceJSON(KEY, layout);
}
