import { cn } from "@/lib/utils";

/** A step's state as a small dot: running, waiting, failed or done. */
export function ChatStatusDot({ status }: { status?: string }) {
  const tone =
    status === "error"
      ? "bg-status-error"
      : status === "running"
        ? "bg-status-running"
        : status === "pending"
          ? "bg-status-waiting"
          : "bg-status-success/80";
  return <span className={cn("pointer-events-none size-1.5 shrink-0 rounded-full", tone)} aria-hidden />;
}
