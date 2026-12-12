import { DROP_DIR_ATTR, DROP_PROJECT_ATTR } from "./fileTreeDnd";
import { importExternal } from "./treeActions";
import { notifyFileTree } from "./treeEvents";

/**
 * A Finder drop over the files panel: copy the dropped files and folders into
 * the folder under the cursor. Returns false when the point isn't over a
 * tree, so the caller can hand the drop to the terminal instead.
 */
export function importDroppedFiles(el: Element | null, paths: string[]): boolean {
  const target = el?.closest(`[${DROP_DIR_ATTR}]`) as HTMLElement | null;
  const projectId = (target?.closest(`[${DROP_PROJECT_ATTR}]`) as HTMLElement | null)?.getAttribute(
    DROP_PROJECT_ATTR,
  );
  if (!target || !projectId) return false;
  const dir = target.getAttribute(DROP_DIR_ATTR) || "";
  void importExternal(projectId, dir, paths).then((added) => {
    if (added.length) notifyFileTree({ projectId, reveal: added[added.length - 1] });
  });
  return true;
}
