// Who imports a file. Free of the editor, which the file tree must not load.
import { toast } from "sonner";
import { checkoutFolder } from "@/lib/checkout";
import { uiStore } from "@/store/store";
import { NavFileReferences } from "../../../../wailsjs/go/main/App";
import type { Usage } from "./usages";
import { startUsages } from "./usagesStore";

/** Imports of a project file, as usages. With dynamicOnly, just the ones that load it on demand. */
export async function importsOf(
  checkout: string,
  root: string,
  path: string,
  dynamicOnly: boolean,
): Promise<Usage[]> {
  const found = (await NavFileReferences(checkout, path, dynamicOnly).catch(() => null)) ?? [];
  return found.map((r) => ({
    absPath: `${root.replace(/\/+$/, "")}/${r.path}`,
    label: r.path,
    line: r.line,
    column: r.column,
    endColumn: r.endColumn,
    text: r.text,
    indent: r.indent,
    kind: r.kind === "lazy" ? "lazy" : "import",
  }));
}

/** Opens the usages panel on every import of a project file. */
export async function findFileUsages(checkout: string, path: string) {
  const root = checkoutFolder(checkout, uiStore.get().projects);
  if (!root) return;
  const name = path.split("/").pop() || path;
  const show = startUsages(name);
  const items = await importsOf(checkout, root, path, false);
  if (show(items) && items.length === 0) toast.info(`No usages of ${name}`);
}
