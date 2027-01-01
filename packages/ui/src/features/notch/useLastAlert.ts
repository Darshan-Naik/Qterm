import { useEffect, useState } from "react";
import type { NotchAlert } from "./types";

/** As long as the island takes to fold back into the housing. */
const FOLD_MS = 260;

/** The alert on show, and the last one a moment longer, so it fades with the island. */
export function useLastAlert(alert: NotchAlert | null | undefined): NotchAlert | null {
  const [last, setLast] = useState<NotchAlert | null>(null);
  useEffect(() => {
    if (alert) {
      setLast(alert);
      return;
    }
    const timer = window.setTimeout(() => setLast(null), FOLD_MS);
    return () => window.clearTimeout(timer);
  }, [alert]);
  return alert ?? last;
}
