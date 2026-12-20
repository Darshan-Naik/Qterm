import { useEffect, useState } from "react";
import type { NotchAlert } from "./types";

const RETAIN_MS = 260;

/** Keeps the last alert mounted while the island shrinks back, so it fades instead of popping. */
export function useRetainedAlert(alert: NotchAlert | null): NotchAlert | null {
  const [retained, setRetained] = useState<NotchAlert | null>(alert);
  useEffect(() => {
    if (alert) {
      setRetained(alert);
      return;
    }
    const t = window.setTimeout(() => setRetained(null), RETAIN_MS);
    return () => window.clearTimeout(t);
  }, [alert]);
  return alert ?? retained;
}
