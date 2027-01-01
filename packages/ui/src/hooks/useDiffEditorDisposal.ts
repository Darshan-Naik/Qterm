import { useLayoutEffect, type RefObject } from "react";
import type { editor } from "monaco-editor";

/**
 * Lets go of a diff editor's two texts when it leaves the page. They come off
 * the widget first (Monaco throws when one it still shows is disposed), which
 * has to happen before the wrapper's own clean-up: a layout effect is undone
 * ahead of that one. Call it from what renders <DiffEditor>, which is told to
 * keep both models (keepCurrentOriginalModel, keepCurrentModifiedModel).
 */
export function useDiffEditorDisposal(ref: RefObject<editor.IStandaloneDiffEditor | null>) {
  useLayoutEffect(
    () => () => {
      const diff = ref.current;
      ref.current = null;
      if (!diff) return;
      try {
        const model = diff.getModel();
        diff.setModel(null);
        model?.original?.dispose();
        model?.modified?.dispose();
      } catch {
        // Already torn down.
      }
    },
    [ref]
  );
}
