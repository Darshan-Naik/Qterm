// Drag payload for moving entries inside the tree. Its own type, so a tree
// drag is never mistaken for text or for files dragged in from Finder.
export const TREE_MOVE_MIME = "application/x-qterm-tree-move";

export type TreeMovePayload = { projectId: string; path: string };

export function isTreeMove(e: { dataTransfer: DataTransfer | null }): boolean {
  return !!e.dataTransfer?.types.includes(TREE_MOVE_MIME);
}

export function readTreeMove(e: { dataTransfer: DataTransfer | null }): TreeMovePayload | null {
  const raw = e.dataTransfer?.getData(TREE_MOVE_MIME);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as TreeMovePayload;
    return typeof parsed.projectId === "string" && typeof parsed.path === "string" ? parsed : null;
  } catch {
    return null;
  }
}

/** Data attributes that let a Finder drop land in the folder under the cursor. */
export const DROP_DIR_ATTR = "data-files-drop-dir";
export const DROP_PROJECT_ATTR = "data-files-project";
