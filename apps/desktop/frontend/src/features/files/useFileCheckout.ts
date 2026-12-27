import { useMemo } from "react";
import { checkoutFolder } from "@/lib/checkout";
import { useQueryWhen } from "@/queries/useQueryWhen";
import { useUI } from "@/store/ui";
import { CheckoutAt } from "../../../wailsjs/go/main/App";

/** The checkout an open file is in: its id, its folder and the file's path from there. */
export type FileCheckout = { id: string; root: string; path: string };

/**
 * Which of a project's checkouts an open file belongs to, for what works per
 * checkout: its language server, its imports. `folder` is where the tab says
 * the file is, "" for the project's own folder. Null for a file in no project,
 * and until the app has told which checkout a folder is.
 */
export function useFileCheckout(projectId: string | null, folder: string, absPath: string): FileCheckout | null {
  const { data: found } = useQueryWhen<string>(["checkout-at", projectId ?? "", folder], {
    fetcher: () => CheckoutAt(projectId ?? "", folder),
    enabled: !!projectId && !!folder,
    staleTime: 60_000,
    persist: false,
  });
  const id = folder ? found || "" : (projectId ?? "");
  const root = useUI((s) => (id ? checkoutFolder(id, s.projects) : ""));
  return useMemo(
    () => (root && absPath.startsWith(`${root}/`) ? { id, root, path: absPath.slice(root.length + 1) } : null),
    [id, root, absPath]
  );
}
