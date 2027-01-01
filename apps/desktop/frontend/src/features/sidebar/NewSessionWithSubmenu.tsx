import { Fragment } from "react";
import { MessageSquare, Sparkles, Terminal } from "lucide-react";
import {
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
} from "@/components/ui/context-menu";
import { createAgentChat } from "@/lib/sessions";
import { useAgentAdapters } from "@/hooks/useAgentAdapters";
import { useUI } from "@/store/ui";
import { AgentIcon } from "./AgentIcon";

/**
 * Context-menu submenu listing Chat and CLI launch combinations for every
 * connected, enabled agent provider.
 */
export function NewSessionWithSubmenu({
  projectId,
  cwd,
}: {
  projectId: string;
  cwd?: string;
}) {
  const machineId = useUI((s) => s.projects.find((p) => p.id === projectId)?.machine ?? "");
  const providers = useAgentAdapters(true, machineId).filter((a) => a.installed);

  if (providers.length === 0) return null;

  return (
    <ContextMenuSub>
      <ContextMenuSubTrigger>
        <Sparkles className="size-3.5 opacity-70" />
        New session with
      </ContextMenuSubTrigger>
      <ContextMenuSubContent className="max-h-80 min-w-[13.5rem] overflow-y-auto">
        {providers.map((cli, idx) => (
          <Fragment key={cli.id}>
            {idx > 0 ? <ContextMenuSeparator /> : null}
            {cli.chat ? (
              <ContextMenuItem
                onClick={() =>
                  void createAgentChat(projectId, { adapterId: cli.id, view: "chat", cwd })
                }
              >
                <AgentIcon agent={cli.id} className="size-3.5 shrink-0" />
                <span className="min-w-0 flex-1 truncate">New {cli.name} chat</span>
                <MessageSquare className="size-3 shrink-0 opacity-50" />
              </ContextMenuItem>
            ) : null}
            <ContextMenuItem
              onClick={() =>
                void createAgentChat(projectId, { adapterId: cli.id, view: "cli", cwd })
              }
            >
              <AgentIcon agent={cli.id} className="size-3.5 shrink-0" />
              <span className="min-w-0 flex-1 truncate">New {cli.name} CLI</span>
              <Terminal className="size-3 shrink-0 opacity-50" />
            </ContextMenuItem>
          </Fragment>
        ))}
      </ContextMenuSubContent>
    </ContextMenuSub>
  );
}
