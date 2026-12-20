import { Check, Hand } from "lucide-react";
import { ActivityBars } from "./ActivityBars";
import { NOTCH_COLORS, notchSize, urgencyColor } from "./notchTokens";
import type { NotchActivity, NotchDisplay } from "./types";

type NotchCompactProps = {
  display: NotchDisplay;
  alertsOnly: boolean;
  activity: NotchActivity;
  pendingCount: number;
  animate: boolean;
  onClick: () => void;
};

/** Small ears either side of the camera: what is waiting, working or done. */
export function NotchCompact({ display, alertsOnly, activity, pendingCount, animate, onClick }: NotchCompactProps) {
  const notch = notchSize(display);
  const needs = Math.max(activity.input.length, pendingCount);
  const color = urgencyColor(activity, alertsOnly);
  const running = !alertsOnly && activity.running.length > 0;
  const done = !alertsOnly && activity.done.length > 0;

  return (
    <button
      type="button"
      onClick={onClick}
      className="flex w-full cursor-pointer items-center justify-between text-white outline-none"
      style={{ height: notch.height }}
    >
      <span className="flex min-w-[56px] flex-1 items-center justify-end gap-1.5 pl-3 pr-2.5">
        {color ? <span className="size-1.5 shrink-0 rounded-full" style={{ backgroundColor: color }} /> : null}
        {needs > 0 ? (
          <span
            className="size-2 rounded-full"
            style={{
              backgroundColor: NOTCH_COLORS.waiting,
              boxShadow: "0 0 8px rgba(245, 158, 11, 0.75)",
              animation: animate ? "notch-pulse 1.8s ease-in-out infinite" : undefined,
            }}
          />
        ) : running ? (
          <ActivityBars animate={animate} />
        ) : done ? (
          <span className="flex size-3.5 items-center justify-center rounded-full bg-[#34d399]/20 text-[#34d399]">
            <Check className="size-2.5 stroke-[2.6]" />
          </span>
        ) : null}
      </span>

      <span className="shrink-0" style={{ width: notch.width }} aria-hidden />

      <span className="flex min-w-[56px] flex-1 items-center justify-start gap-1.5 pl-2.5 pr-3 font-mono text-[11px] font-medium tabular-nums">
        {needs > 0 ? (
          <span className="flex items-center gap-1 rounded-full bg-[#f59e0b]/20 px-1.5 py-0.5 text-[10.5px] leading-none text-[#fbbf24]">
            <Hand className="size-2.5" />
            <span>{needs}</span>
          </span>
        ) : running ? (
          <span className="text-[#93c5fd]">{activity.running.length}</span>
        ) : done ? (
          <span className="rounded-full bg-[#34d399]/18 px-1.5 py-0.5 text-[10.5px] leading-none text-[#34d399]">
            {activity.done.length}
          </span>
        ) : null}
      </span>
    </button>
  );
}
