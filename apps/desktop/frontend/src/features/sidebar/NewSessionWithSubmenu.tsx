import { Fragment, useMemo } from "react";
import { MessageSquare, Sparkles, Terminal } from "lucide-react";
import {
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
} from "@/components/ui/context-menu";
import { createAgentChat } from "@/lib/sessions";
import { useAgentCLIs, useDisabledProviders } from "@/queries";
import { AgentIcon } from "./AgentIcon";

type CLIEntry = {
  id: string;
  name: string;
  available?: boolean;
  installed?: boolean;
  features?: { chat?: boolean };
};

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
  const { data: rawClis } = useAgentCLIs();
  const { data: disabledMap } = useDisabledProviders();

  const providers = useMemo(() => {
    const list = ((rawClis as CLIEntry[] | null) ?? []).filter(
      (c) =>
        c.id &&
        c.id !== "plain" &&
        (c.available || c.installed) &&
        !(disabledMap && disabledMap[c.id])
    );
    return list;
  }, [rawClis, disabledMap]);

  if (providers.length === 0) return null;

  return (
    <ContextMenuSub>
      <ContextMenuSubTrigger>
        <Sparkles className="size-3.5 opacity-70" />
        New session with
      </ContextMenuSubTrigger>
      <ContextMenuSubContent className="min-w-[13.5rem]">
        {providers.map((cli, idx) => (
          <Fragment key={cli.id}>
            {idx > 0 ? <ContextMenuSeparator /> : null}
            {cli.features?.chat ? (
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
