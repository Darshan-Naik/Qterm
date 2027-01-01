import { cn } from "@/lib/utils";
import { serverStatus, type StatusTone } from "./serverLines";
import type { SharedServer } from "./sharedServers";

const INK: Record<StatusTone, string> = {
  ok: "text-muted-foreground",
  warn: "text-status-waiting",
  bad: "text-status-error",
  busy: "text-muted-foreground",
  off: "text-muted-foreground",
};

/** How a server is doing, in a word or two. */
export function ServerStatusText({ server, className }: { server: SharedServer; className?: string }) {
  const { label, tone } = serverStatus(server);
  return <span className={cn(INK[tone], className)}>{label}</span>;
}
