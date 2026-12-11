/**
 * Legacy stub: git now opens in the left sidebar panel instead of a floating popover.
 * Kept so older call sites compile without mounting UI.
 */
export function GitToolkitPopover(_props: {
  projectId: string;
  path: string;
  projectName: string;
  paneId: string | null;
  side?: "right" | "bottom";
}) {
  return null;
}
