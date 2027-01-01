import { useEffect, useState, useSyncExternalStore } from "react";
import { editorAutoSave } from "@/features/files/autoSavePref";
import { isUnsaved, subscribeUnsaved } from "@/lib/unsavedWork";

/** With auto save on, text is unsaved for a moment at every pause: the dot is for what stays so. */
const AUTO_SAVE_MS = 2000;

/** Whether the text under this key (a file's absolute path) is unsaved. */
export const useIsUnsaved = (key: string): boolean => useSyncExternalStore(subscribeUnsaved, () => isUnsaved(key));

/** Whether a tab's unsaved dot should show: waits a beat while auto save is on. */
export function useShownUnsaved(dirty: boolean): boolean {
  const autoSave = editorAutoSave.useValue();
  const [lasted, setLasted] = useState(false);
  useEffect(() => {
    if (!dirty || !autoSave) return;
    const timer = window.setTimeout(() => setLasted(true), AUTO_SAVE_MS);
    return () => {
      window.clearTimeout(timer);
      setLasted(false);
    };
  }, [dirty, autoSave]);
  return dirty && (!autoSave || lasted);
}
