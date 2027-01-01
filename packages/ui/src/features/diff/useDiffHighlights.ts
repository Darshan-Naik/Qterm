import { useCallback, useEffect, useReducer } from "react";
import type { DiffFile } from "./parseDiff";
import { colourRows, coloursOf, useDiffTheme } from "./useDiffHighlight";

/**
 * Syntax colours for the files in view, for a list that shows many at once.
 * Pass a stable array: only its files are coloured, one after another. The
 * returned lookup answers for any file coloured so far.
 */
export function useDiffHighlights(
  inView: readonly DiffFile[]
): (file: DiffFile) => ReadonlyMap<number, string> | undefined {
  const theme = useDiffTheme();
  const [, coloured] = useReducer((n: number) => n + 1, 0);

  useEffect(() => {
    let alive = true;
    for (const file of inView) {
      if (file.binary || coloursOf(file.lines, theme)) continue;
      void colourRows(file.path, file.lines, theme, () => alive)
        .then((html) => {
          if (html && alive) coloured();
        })
        .catch(() => undefined);
    }
    return () => {
      alive = false;
    };
  }, [inView, theme]);

  return useCallback((file) => coloursOf(file.lines, theme), [theme]);
}
