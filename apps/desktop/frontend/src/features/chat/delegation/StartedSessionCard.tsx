import { memo } from "react";
import { Maximize2, Square } from "lucide-react";
import { toast } from "sonner";
import { ChatOrb } from "@/features/orb";
import { AgentIcon, agentLabel } from "@/features/sidebar/AgentIcon";
import { errorMessage } from "@/lib/errorMessage";
import { projectAccent } from "@/lib/projectColors";
import { unarchiveSession } from "@/lib/sessionArchive";
import { focusSession } from "@/lib/sessions";
import { cn } from "@/lib/utils";
import { useUI } from "@/store/ui";
import { ChatInterrupt } from "../../../../wailsjs/go/main/App";
import { asRecord } from "../toolInput";
import type { ChatItem } from "../types";
import { useAgentModels } from "../useAgentModels";
import { useFollowedChat } from "../useChatSession";
import { latestDoing } from "./latestDoing";
import { startedSessionId } from "./taskMessages";
import { useStartedLook } from "./useStartedLook";

const ACTION =
  "relative z-10 flex size-6 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground";

/**
 * A session the agent started, in the conversation that started it: who is on
 * it, how it is getting on, and what came of it. Opens beside the conversation.
 * Once it has scrolled away, DelegatesBar keeps it in reach.
 */
export const StartedSessionCard = memo(function StartedSessionCard({
  item,
  onOpen,
}: {
  item: ChatItem;
  onOpen: (sessionId: string) => void;
}) {
  const id = startedSessionId(item.result);
  const session = useUI((s) => (id ? s.sessions.find((x) => x.id === id) : undefined));
  const archived = useUI((s) => (id && !session ? s.archivedSessions.find((x) => x.id === id) : undefined));
  const project = useUI((s) => (session?.worktree ? s.projects.find((p) => p.id === session.projectId) : undefined));
  const look = useStartedLook(id);
  // Only while there is something to follow.
  const chat = useFollowedChat(id ?? "", !!look?.live);
  const models = useAgentModels();

  const shown = session ?? archived;
  const starting = item.status === "running";
  const input = asRecord(item.input);
  const field = (key: string) => (typeof input[key] === "string" ? (input[key] as string) : "");
  const title = shown?.name || field("title") || field("name") || "New session";
  const agent = shown?.adapterId || field("agent") || field("adapterId");
  // While another agent is set up to take over, the model shown is that one's.
  const modelId = (chat?.nextAgent ? "" : chat?.model) || field("model");
  const model = models[agent]?.find((m) => m.id === modelId)?.label ?? modelId;
  const line = look?.live ? latestDoing(chat?.items) : session?.delegated?.summary;
  const label = starting
    ? "Starting"
    : (look?.label ?? (archived ? "Archived" : item.status === "error" ? "Didn’t start" : "Closed"));

  return (
    <div className="my-1 overflow-hidden rounded-xl border border-border/70 bg-muted/20 text-[13px]">
      <div className={cn("relative flex items-center gap-2.5 px-3 py-2 transition-colors", shown && "hover:bg-accent/40")}>
        {/* The whole row opens it: one button laid under its contents, as the
            others on it can't be inside one. */}
        {shown ? (
          <button
            type="button"
            onClick={() => (session ? onOpen(session.id) : void unarchiveSession(shown.id))}
            aria-label={`Open ${title}`}
            className="absolute inset-0 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-ring"
          />
        ) : null}
        <span className="pointer-events-none flex size-7 shrink-0 items-center justify-center rounded-lg bg-background ring-1 ring-inset ring-border/70">
          <AgentIcon agent={agent} className="size-4" />
        </span>
        <span className="pointer-events-none flex min-w-0 flex-1 flex-col">
          <span className="flex min-w-0 items-center gap-1.5">
            <span className="min-w-0 truncate font-medium text-foreground">{title}</span>
            <span className="min-w-0 shrink-[4] truncate text-[11.5px] text-muted-foreground">
              {[agent && agentLabel(agent), model].filter(Boolean).join(" · ")}
            </span>
            {project && session?.worktree ? (
              <span className="flex min-w-0 items-center gap-1 text-[11.5px] text-muted-foreground">
                <span
                  aria-hidden
                  className="size-2 shrink-0 rounded-[3px]"
                  style={{ backgroundColor: projectAccent(project.color) }}
                />
                <span className="truncate">{session.worktree.split("/").pop()}</span>
              </span>
            ) : null}
          </span>
          {line ? <span className="truncate text-[12px] text-muted-foreground">{line}</span> : null}
        </span>
        <span
          className="pointer-events-none flex shrink-0 items-center gap-1.5 text-[11.5px] font-medium text-muted-foreground"
          style={look?.color ? { color: look.color } : undefined}
        >
          {starting || look?.live ? <ChatOrb kind={label === "Needs you" ? "waiting" : "agent"} size={14} /> : null}
          {label}
        </span>
        {session && look?.live ? (
          <button
            type="button"
            onClick={() =>
              void ChatInterrupt(session.id).catch((e) => toast.error(errorMessage(e, "Could not stop it")))
            }
            aria-label="Stop"
            title="Stop"
            className={ACTION}
          >
            <Square className="size-3 fill-current" />
          </button>
        ) : null}
        {session ? (
          <button
            type="button"
            onClick={() => void focusSession(session.id)}
            aria-label="Open in its own tab"
            title="Open in its own tab"
            className={ACTION}
          >
            <Maximize2 className="size-3.5" />
          </button>
        ) : null}
      </div>
      {item.status === "error" && item.result ? (
        <div className="border-t border-border/60 px-3 py-2 text-[12px] break-words text-status-error">{item.result}</div>
      ) : null}
    </div>
  );
});
