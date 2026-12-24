import { readDeviceRecord, writeDeviceJSON } from "@/lib/deviceStore";

/** Which panes the team view shows and on which side the chat sits (per device). */
export type TeamViewLayout = {
  graph: boolean;
  log: boolean;
  chat: boolean;
  /** Chat on the left of the graph instead of the right. */
  chatFirst: boolean;
};

const KEY = "qterm:team-view-layout";
const DEFAULT_LAYOUT: TeamViewLayout = { graph: true, log: true, chat: true, chatFirst: false };

export function loadTeamViewLayout(): TeamViewLayout {
  const next = { ...DEFAULT_LAYOUT, ...readDeviceRecord<boolean>(KEY) };
  // Never save the view into a blank page.
  return next.graph || next.log || next.chat ? next : DEFAULT_LAYOUT;
}

export function saveTeamViewLayout(layout: TeamViewLayout) {
  writeDeviceJSON(KEY, layout);
}
