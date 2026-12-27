import { checkoutFolder } from "@/lib/checkout";

// Drag payload for moving entries inside the tree. Its own type, so a tree
// drag is never mistaken for text or for files dragged in from Finder.
export const TREE_MOVE_MIME = "application/x-qterm-tree-move";

/** `path` is from the root of the checkout (lib/checkout). */
export type TreeMovePayload = { checkout: string; path: string };

export function isTreeMove(e: { dataTransfer: DataTransfer | null }): boolean {
  return !!e.dataTransfer?.types.includes(TREE_MOVE_MIME);
}

export function readTreeMove(e: { dataTransfer: DataTransfer | null }): TreeMovePayload | null {
  const raw = e.dataTransfer?.getData(TREE_MOVE_MIME);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as TreeMovePayload;
    return typeof parsed.checkout === "string" && typeof parsed.path === "string" ? parsed : null;
  } catch {
    return null;
  }
}

/** The dragged entry's absolute path. */
export function treeMovePath(entry: TreeMovePayload, projects: Parameters<typeof checkoutFolder>[1]): string {
  const root = checkoutFolder(entry.checkout, projects);
  return root ? `${root}/${entry.path}` : entry.path;
}

/** Data attributes that let a Finder drop land in the folder under the cursor. */
export const DROP_DIR_ATTR = "data-files-drop-dir";
export const DROP_CHECKOUT_ATTR = "data-files-checkout";
