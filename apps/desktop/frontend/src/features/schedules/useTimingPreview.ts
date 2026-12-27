import { useEffect, useState } from "react";
import { PreviewScheduleTiming } from "../../../wailsjs/go/main/App";
import { formatRunTimestamp } from "./format";
import type { ScheduleTiming } from "./types";

export type TimingPreview = { ok: boolean; text: string };

/** When it next runs, or why it can't, checked as it is edited. */
export function useTimingPreview(timing: ScheduleTiming, enabled = true): TimingPreview | null {
  const [preview, setPreview] = useState<TimingPreview | null>(null);
  const key = JSON.stringify(timing);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void PreviewScheduleTiming(JSON.parse(key) as ScheduleTiming)
        .then((result) => {
          if (cancelled) return;
          const r = result as { ok: boolean; nextRunAt?: number; error?: string };
          if (!r.ok) {
            setPreview({ ok: false, text: r.error || "Invalid schedule" });
            return;
          }
          setPreview(r.nextRunAt ? { ok: true, text: `Next run ${formatRunTimestamp(r.nextRunAt)}` } : null);
        })
        .catch(() => {
          if (!cancelled) setPreview({ ok: false, text: "Could not validate schedule" });
        });
    }, 200);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [key, enabled]);

  return preview;
}
