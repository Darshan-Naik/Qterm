import { readDeviceRecord, writeDeviceJSON } from "@/lib/deviceStore";

/** Which panes the orchestrator view shows and on which side the chat sits (per device). */
export type OrchestratorViewLayout = {
  graph: boolean;
  log: boolean;
  chat: boolean;
  /** Chat on the left of the graph instead of the right. */
  chatFirst: boolean;
};

const KEY = "qterm:orchestrator-view-layout";
const DEFAULT_LAYOUT: OrchestratorViewLayout = { graph: true, log: true, chat: true, chatFirst: false };

export function loadOrchestratorViewLayout(): OrchestratorViewLayout {
  const next = { ...DEFAULT_LAYOUT, ...readDeviceRecord<boolean>(KEY) };
  // Never save the view into a blank page.
  return next.graph || next.log || next.chat ? next : DEFAULT_LAYOUT;
}

export function saveOrchestratorViewLayout(layout: OrchestratorViewLayout) {
  writeDeviceJSON(KEY, layout);
}
