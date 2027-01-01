import { DROP_DIR_ATTR, DROP_CHECKOUT_ATTR } from "./fileTreeDnd";
import { importExternal } from "./treeActions";
import { notifyFileTree } from "./treeEvents";

/**
 * A Finder drop over the files panel: copy the dropped files and folders into
 * the folder under the cursor. Returns false when the point isn't over a
 * tree, so the caller can hand the drop to the terminal instead.
 */
export function importDroppedFiles(el: Element | null, paths: string[]): boolean {
  const target = el?.closest(`[${DROP_DIR_ATTR}]`) as HTMLElement | null;
  const checkout = (target?.closest(`[${DROP_CHECKOUT_ATTR}]`) as HTMLElement | null)?.getAttribute(
    DROP_CHECKOUT_ATTR,
  );
  if (!target || !checkout) return false;
  const dir = target.getAttribute(DROP_DIR_ATTR) || "";
  void importExternal(checkout, dir, paths).then((added) => {
    if (added.length) notifyFileTree({ checkout, reveal: added[added.length - 1] });
  });
  return true;
}
