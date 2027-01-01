import { useCallback, useEffect, useRef, useState } from "react";
import { ANSWER_GUARD_MS } from "./approvalKeys";
import { isWindowFocused } from "./windowState";

/**
 * How long a request has been there to read, in a window the user is in: time
 * spent behind another app doesn't count. `ready` is once a key may answer it.
 */
export function useRequestAge(requestId: string): { ageMs: () => number; ready: boolean } {
  const since = useRef<number | null>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let timer = 0;
    const stop = () => {
      window.clearTimeout(timer);
      since.current = null;
      setReady(false);
    };
    const look = () => {
      if (!isWindowFocused()) stop();
      else if (since.current === null) {
        since.current = performance.now();
        timer = window.setTimeout(() => setReady(true), ANSWER_GUARD_MS);
      }
    };
    look();
    window.addEventListener("focus", look);
    window.addEventListener("blur", stop);
    document.addEventListener("visibilitychange", look);
    return () => {
      stop();
      window.removeEventListener("focus", look);
      window.removeEventListener("blur", stop);
      document.removeEventListener("visibilitychange", look);
    };
  }, [requestId]);
  const ageMs = useCallback(
    () => (isWindowFocused() && since.current !== null ? performance.now() - since.current : 0),
    []
  );
  return { ageMs, ready };
}
