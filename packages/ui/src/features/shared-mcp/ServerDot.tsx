import { cn } from "@/lib/utils";
import { serverStatus, type StatusTone } from "./serverLines";
import type { SharedServer } from "./sharedServers";

const DOTS: Record<StatusTone, string> = {
  ok: "bg-status-success",
  warn: "bg-status-waiting",
  bad: "bg-status-error",
  busy: "bg-muted-foreground/50",
  off: "bg-muted-foreground/50",
};

/** How a server is doing, as a dot. What it says is in words beside it. */
export function ServerDot({ server, className }: { server: SharedServer; className?: string }) {
  return <span aria-hidden className={cn("size-1.5 shrink-0 rounded-full", DOTS[serverStatus(server).tone], className)} />;
}
