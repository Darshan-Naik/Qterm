import { useEffect, useState } from "react";
import { PreviewAutomationSchedule } from "../../../wailsjs/go/main/App";
import { formatRunTimestamp } from "./format";
import type { AutomationSchedule } from "./types";

export type SchedulePreview = { ok: boolean; text: string };

/** When the schedule next runs, or why it can't, checked as it is edited. */
export function useSchedulePreview(schedule: AutomationSchedule, enabled = true): SchedulePreview | null {
  const [preview, setPreview] = useState<SchedulePreview | null>(null);
  const key = JSON.stringify(schedule);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void PreviewAutomationSchedule(JSON.parse(key) as AutomationSchedule)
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
