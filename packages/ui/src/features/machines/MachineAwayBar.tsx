import { useEffect, useState } from "react";
import { Loader2, Unplug } from "lucide-react";
import { Button } from "@/components/ui/button";
import { machineAway, type Machine } from "@/lib/machineNames";
import { cn } from "@/lib/utils";
import { reachMachine } from "./manageMachine";

/** A connection that blinks is back before there is anything to say. */
const BLINK_MS = 800;

/**
 * Where something on a machine is shown while the machine can't be reached: that
 * it can't, why, and the way back. `note` is what that means for what is shown.
 */
export function MachineAwayBar({ machine, note, className }: { machine: Machine; note?: string; className?: string }) {
  const { busy, title, why, action } = machineAway(machine);
  const [blinking, setBlinking] = useState(busy);
  useEffect(() => {
    const timer = window.setTimeout(() => setBlinking(false), BLINK_MS);
    return () => window.clearTimeout(timer);
  }, []);
  if (busy && blinking) return null;
  const Icon = busy ? Loader2 : Unplug;
  return (
    <div
      role="status"
      className={cn(
        "flex items-center gap-2.5 rounded-lg border border-border/60 bg-card px-3 py-2 text-sm",
        className
      )}
    >
      <Icon className={cn("size-3.5 shrink-0 text-status-waiting", busy && "animate-spin")} aria-hidden />
      <div className="min-w-0 flex-1">
        <div className="truncate font-medium">{title}</div>
        {why || note ? (
          <p className="text-xs leading-relaxed text-muted-foreground">{[why, note].filter(Boolean).join(" ")}</p>
        ) : null}
      </div>
      {action ? (
        <Button size="sm" variant="outline" className="shrink-0" onClick={() => reachMachine(machine)}>
          {action}
        </Button>
      ) : null}
    </div>
  );
}
