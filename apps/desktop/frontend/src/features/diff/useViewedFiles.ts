import { useCallback, useEffect, useState } from "react";

/** path → signature of the file's diff when it was ticked. */
type ViewedMap = Record<string, string>;

function read(key: string): ViewedMap {
  try {
    const raw = window.localStorage.getItem(key);
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    return parsed && typeof parsed === "object" ? (parsed as ViewedMap) : {};
  } catch {
    return {};
  }
}

/** Files ticked as viewed in a review, per device (localStorage under key). */
export function useViewedFiles(key: string) {
  const [viewed, setViewed] = useState<ViewedMap>(() => read(key));

  useEffect(() => {
    setViewed(read(key));
  }, [key]);

  const setFileViewed = useCallback(
    (path: string, signature: string | null) => {
      setViewed((current) => {
        const next = { ...current };
        if (signature === null) delete next[path];
        else next[path] = signature;
        try {
          if (Object.keys(next).length === 0) window.localStorage.removeItem(key);
          else window.localStorage.setItem(key, JSON.stringify(next));
        } catch {
          // Storage unavailable: the ticks last for this window only.
        }
        return next;
      });
    },
    [key]
  );

  return { viewed, setFileViewed };
}
