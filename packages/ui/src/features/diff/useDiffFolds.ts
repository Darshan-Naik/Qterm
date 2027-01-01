import { useCallback, useMemo, useRef, useState } from "react";
import { diffSignature } from "./diffSignature";
import type { DiffFile } from "./parseDiff";
import { useViewedFiles } from "./useViewedFiles";

/** Files with more changed lines than this start folded. */
const LARGE_FILE_CHANGES = 800;

/**
 * Which files of a many-file diff are open and which are ticked as viewed. A
 * file is folded when the user folded it, else when it's ticked, else when
 * it's big. The row callbacks keep their identity, so folding one file
 * doesn't re-render the others.
 */
export function useDiffFolds(files: readonly DiffFile[] | null, viewedKey: string) {
  const [folded, setFolded] = useState<Record<string, boolean>>({});
  const { viewed, setFileViewed } = useViewedFiles(viewedKey);

  const isViewed = useCallback((file: DiffFile) => viewed[file.path] === diffSignature(file), [viewed]);
  const isExpanded = useCallback(
    (file: DiffFile) => {
      const choice = folded[file.path];
      if (choice !== undefined) return !choice;
      if (isViewed(file)) return false;
      return file.additions + file.deletions <= LARGE_FILE_CHANGES;
    },
    [folded, isViewed]
  );

  const byPath = useMemo(() => new Map((files ?? []).map((f) => [f.path, f])), [files]);
  const latest = useRef({ byPath, isExpanded, isViewed });
  latest.current = { byPath, isExpanded, isViewed };

  const toggleExpanded = useCallback((path: string) => {
    const { byPath: map, isExpanded: expanded } = latest.current;
    const file = map.get(path);
    if (file) setFolded((cur) => ({ ...cur, [path]: expanded(file) }));
  }, []);

  const toggleViewed = useCallback(
    (path: string) => {
      const { byPath: map, isViewed: seen } = latest.current;
      const file = map.get(path);
      if (!file) return;
      const next = !seen(file);
      setFileViewed(path, next ? diffSignature(file) : null);
      // Ticking folds the file; unticking opens it back up.
      setFolded((cur) => ({ ...cur, [path]: next }));
    },
    [setFileViewed]
  );

  const expand = useCallback((path: string) => setFolded((cur) => ({ ...cur, [path]: false })), []);
  const setAllExpanded = useCallback((expanded: boolean) => {
    setFolded(Object.fromEntries([...latest.current.byPath.keys()].map((path) => [path, !expanded])));
  }, []);
  const reset = useCallback(() => setFolded({}), []);

  return {
    byPath,
    isViewed,
    isExpanded,
    toggleExpanded,
    toggleViewed,
    expand,
    setAllExpanded,
    reset,
    viewedCount: files?.filter(isViewed).length ?? 0,
    anyExpanded: files?.some(isExpanded) ?? false,
  };
}
