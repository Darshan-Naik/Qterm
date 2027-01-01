import { machineTone, type MachineStatus } from "@/lib/machineNames";
import { cn } from "@/lib/utils";

const TONES = {
  ok: "bg-status-success",
  busy: "bg-status-waiting",
  bad: "bg-status-error",
  off: "bg-muted-foreground/40",
} as const;

/** How the app stands with a machine, as a dot. What it says is beside it, or its title. */
export function MachineDot({ status, title, className }: { status: MachineStatus; title?: string; className?: string }) {
  return (
    <span
      role={title ? "img" : undefined}
      aria-label={title}
      title={title}
      className={cn("size-1.5 shrink-0 rounded-full", TONES[machineTone(status)], className)}
    />
  );
}
