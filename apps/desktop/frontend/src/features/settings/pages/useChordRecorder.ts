import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { setKeybindingCapturing } from "@/lib/shortcuts";

/**
 * Listens for the next shortcut while `recording`. `onKey` returns true once it
 * has what it needs; Escape and a press outside `rowRef` cancel.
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
    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("pointerdown", onPointerDown, true);
      setKeybindingCapturing(false);
    };
  }, [recording, rowRef, stop]);

  return { recording, start: () => setRecording(true) };
}
