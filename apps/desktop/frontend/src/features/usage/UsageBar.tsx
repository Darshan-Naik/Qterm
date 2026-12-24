import { cn } from "@/lib/utils";
import { usageTone, type UsageTone } from "./headline";

const FILL: Record<UsageTone, string> = {
  ok: "bg-status-running",
  warn: "bg-status-waiting",
  danger: "bg-status-error",
};

/** How full a limit window is. */
export function UsageBar({ percent, className }: { percent: number; className?: string }) {
  return (
    <span className={cn("block h-1.5 overflow-hidden rounded-full bg-border/60", className)}>
      <span
        className={cn("block h-full rounded-full transition-[width] duration-300", FILL[usageTone(percent)])}
        style={{ width: `${Math.max(3, Math.min(100, percent))}%` }}
      />
    </span>
  );
}
