import { useRef } from "react";
import { ANSWER_GUARD_MS } from "@/features/approvals/approvalKeys";
import { cn } from "@/lib/utils";
import { notchApi } from "./notchApi";
import type { ActionTone, NotchAlert } from "./types";

const TONE: Record<ActionTone, string> = {
  primary: "bg-status-success font-medium text-black data-[lit]:brightness-110",
  danger: "bg-status-error/20 text-white/90 data-[lit]:bg-status-error/40",
  neutral: "bg-white/10 text-white/85 data-[lit]:bg-white/20",
};

/** An alert's answers, the likely one on the far right. */
export function NotchActions({ alert }: { alert: NotchAlert }) {
  const shown = useRef({ id: "", at: 0 });
  if (shown.current.id !== alert.id) shown.current = { id: alert.id, at: performance.now() };
  if (alert.actions.length === 0) return null;
  return (
    <div className="flex items-center justify-end gap-1.5">
      {alert.actions.map((action) => (
        <button
          key={action.id}
          type="button"
          onClick={() => {
            // A click meant for the one before never answers what replaced it.
            if (performance.now() - shown.current.at >= ANSWER_GUARD_MS) notchApi.act(alert.id, action.id);
          }}
          className={cn("h-7 rounded-md px-2.5 text-xs transition-colors", TONE[action.tone])}
        >
          {action.label}
        </button>
      ))}
    </div>
  );
}
