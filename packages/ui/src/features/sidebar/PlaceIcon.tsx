import { ChevronRight, Laptop, Server } from "lucide-react";
import { MachineDot } from "@/features/machines";
import { machineStatusLine, machineTone } from "@/lib/machineNames";
import { useMachine } from "@/lib/machines";
import { cn } from "@/lib/utils";

/**
 * A computer, before its name: this Mac or a machine, with a dot on it while the
 * machine can't be worked with. Under the pointer (of a `group/grp`) it is the
 * chevron that folds what is on it, as a project's swatch is.
 */
export function PlaceIcon({ machineId, folded }: { machineId: string | null; folded: boolean }) {
  const machine = useMachine(machineId ?? undefined);
  const Icon = machineId ? Server : Laptop;
  const status = machine?.status ?? "off";
  const said = machineId ? (machine ? machineStatusLine(machine) : "Not connected") : undefined;
  return (
    <span
      role={said ? "img" : undefined}
      aria-label={said}
      title={said}
      className="relative flex size-[18px] shrink-0 items-center justify-center"
    >
      <span className="relative flex transition-opacity group-hover/grp:opacity-0 pointer-coarse:opacity-100!">
        <Icon aria-hidden className="size-3.5" />
        {machineId && machineTone(status) !== "ok" ? (
          <MachineDot status={status} className="absolute -bottom-0.5 -right-1 ring-2 ring-sidebar" />
        ) : null}
      </span>
      <ChevronRight
        aria-hidden
        className={cn(
          "absolute size-3.5 opacity-0 transition-[rotate,opacity] duration-(--motion-quick) ease-snappy group-hover/grp:opacity-100 pointer-coarse:opacity-0!",
          !folded && "rotate-90"
        )}
      />
    </span>
  );
}
