import { useCallback, useEffect, useRef } from "react";
import { beginLayoutSlide } from "@/lib/layoutSlide";

/** Marks a panel's own slide, for what waits for it to end (lib/layoutSlide). */
export function useLayoutSlide(): { start: () => void; end: () => void } {
  const running = useRef<(() => void) | null>(null);
  const end = useCallback(() => {
    running.current?.();
    running.current = null;
  }, []);
  const start = useCallback(() => {
    // Turned around midway: the new slide begins before the old one is let go.
    const next = beginLayoutSlide();
    end();
    running.current = next;
  }, [end]);
  useEffect(() => end, [end]);
  return { start, end };
}
