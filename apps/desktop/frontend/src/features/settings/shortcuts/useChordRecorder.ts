import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { setKeybindingCapturing } from "@/lib/shortcuts";

/**
 * Listens for the next shortcut while `recording`. `onKey` returns true once it
 * has what it needs. Escape ends it without a change, and so does anything that
 * takes the user's attention elsewhere: a press outside `rowRef`, scrolling
 * away, another window.
 */
export function useChordRecorder(rowRef: RefObject<HTMLElement | null>, onKey: (e: KeyboardEvent) => boolean) {
  const [recording, setRecording] = useState(false);
  const onKeyRef = useRef(onKey);
  onKeyRef.current = onKey;
  const stop = useCallback(() => setRecording(false), []);

  useEffect(() => {
    if (!recording) return;
    setKeybindingCapturing(true);
    const onKeyDown = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === "Escape" || onKeyRef.current(e)) stop();
    };
    const onPointerDown = (e: PointerEvent) => {
      if (!rowRef.current?.contains(e.target as Node)) stop();
    };
    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("scroll", stop, true);
    window.addEventListener("blur", stop);
    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("scroll", stop, true);
      window.removeEventListener("blur", stop);
      setKeybindingCapturing(false);
    };
  }, [recording, rowRef, stop]);

  return { recording, start: useCallback(() => setRecording(true), []), stop };
}
