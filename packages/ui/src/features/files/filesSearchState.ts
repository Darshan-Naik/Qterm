import { useCallback, useSyncExternalStore } from "react";
import type { SearchViewMode } from "@/lib/textSearchTree";

/** A checkout's search in the files panel. */
export type FilesSearch = {
  query: string;
  caseSensitive: boolean;
  wholeWord: boolean;
  include: string;
  exclude: string;
  filtersOpen: boolean;
  viewMode: SearchViewMode;
  /** Folders and files folded in the tree view of the results. */
  collapsed: ReadonlySet<string>;
};

const EMPTY: FilesSearch = {
  query: "",
  caseSensitive: false,
  wholeWord: false,
  include: "",
  exclude: "",
  filtersOpen: false,
  viewMode: "list",
  collapsed: new Set(),
};

// One per checkout and outside the panel, which is unmounted whenever another
// sidebar tab is shown: coming back to Files finds the search as it was.
const searches = new Map<string, FilesSearch>();
const listeners = new Set<() => void>();

function subscribe(cb: () => void): () => void {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

export function useFilesSearch(
  checkout: string,
): [FilesSearch, (patch: Partial<FilesSearch>) => void] {
  const search = useSyncExternalStore(subscribe, () => searches.get(checkout) ?? EMPTY);
  const update = useCallback(
    (patch: Partial<FilesSearch>) => {
      searches.set(checkout, { ...(searches.get(checkout) ?? EMPTY), ...patch });
      for (const cb of listeners) cb();
    },
    [checkout],
  );
  return [search, update];
}
