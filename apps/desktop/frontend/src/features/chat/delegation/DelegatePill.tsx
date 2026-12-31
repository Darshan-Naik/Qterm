import { ProjectDot } from "@/components/project/ProjectDot";
import { ChatOrb } from "@/features/orb";
import { AgentIcon } from "@/features/sidebar/AgentIcon";
import { cn } from "@/lib/utils";
import { useUI, type SessionInfo } from "@/store/ui";
import { useStartedLook } from "./useStartedLook";

/** One delegated task in the strip over the message box. */
export function DelegatePill({
  session,
  active,
  onOpen,
}: {
  session: SessionInfo;
  active: boolean;
  onOpen: () => void;
}) {
  const look = useStartedLook(session.id);
  const color = useUI((s) => s.projects.find((p) => p.id === session.projectId)?.color);
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-pressed={active}
      title={session.delegated?.summary || session.name}
      className={cn(
        "inline-flex h-7 max-w-64 items-center gap-1.5 rounded-lg border border-border/70 bg-muted/30 px-2 text-xs transition-colors focus-ring hover:bg-accent",
        active && "border-primary/50 bg-primary/10"
      )}
    >
      <AgentIcon agent={session.adapterId} className="size-3.5 shrink-0" />
      {color ? <ProjectDot color={color} /> : null}
      <span className="min-w-0 truncate">{session.name}</span>
      {look?.live && look.label === "Working" ? (
        <ChatOrb kind="agent" size={13} />
      ) : (
        <span
          className="shrink-0 text-meta font-medium text-muted-foreground"
          style={look?.color ? { color: look.color } : undefined}
        >
          {look?.label}
        </span>
      )}
    </button>
  );
}
