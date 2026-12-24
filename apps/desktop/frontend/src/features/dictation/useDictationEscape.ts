import { useEffect } from "react";
import { cancelDictation, useDictating } from "./dictation";

/** Escape discards what is being said. Mounted once in each window that can dictate. */
export function useDictationEscape() {
  const dictating = useDictating();
  useEffect(() => {
    if (!dictating) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      cancelDictation();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [dictating]);
}
