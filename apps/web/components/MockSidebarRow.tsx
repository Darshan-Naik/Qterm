import { cn } from "@/lib/cn";
import { AgentStatusOrb, type AgentStatus } from "./AgentStatusOrb";
import { MockAgentIcon } from "./MockAgentIcon";

export function MockSidebarRow({
  label,
  agent,
  focused = false,
  status,
  time,
}: {
  label: string;
  agent?: "agent";
  focused?: boolean;
  status?: AgentStatus | null;
  time?: string;
}) {
  return (
    <div
      className={cn(
        "ml-3 flex items-center gap-2 rounded-md px-2 py-1.5 text-[12px]",
        focused ? "bg-white/8 text-foreground" : "text-muted-foreground",
      )}
    >
      <span className="flex size-5 shrink-0 items-center justify-center">
        {status ? <AgentStatusOrb state={status} /> : <MockAgentIcon agent={agent} />}
      </span>
      <span className="min-w-0 flex-1 truncate leading-4">{label}</span>
      {time ? <span className="text-[10px] text-muted-foreground">{time}</span> : null}
    </div>
  );
}
