import { useEffect } from "react";
import { setUnsaved } from "@/lib/unsavedWork";

/** For text that goes with the component showing it. */
export function useUnsavedWork(key: string, unsaved: boolean): void {
  useEffect(() => {
    if (!unsaved) return;
    setUnsaved(key, true);
    return () => setUnsaved(key, false);
  }, [key, unsaved]);
}
