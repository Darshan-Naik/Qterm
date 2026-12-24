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
  if (alert.actions.length === 0) return null;
  return (
    <div className="mt-2 flex items-center justify-end gap-1.5">
      {alert.actions.map((action) => (
        <button
          key={action.id}
          type="button"
          onClick={() => notchApi.act(alert.id, action.id)}
          className={cn("h-6.5 rounded-lg px-2.5 text-[11.5px] transition-colors", TONE[action.tone])}
        >
          {action.label}
        </button>
      ))}
    </div>
  );
}
