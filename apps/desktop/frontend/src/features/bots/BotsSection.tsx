import { useCallback, useEffect, useState } from "react";
import { Plus } from "lucide-react";
import { EventsOn } from "../../../wailsjs/runtime/runtime";
import {
  CreateBot,
  DefaultAdapterID,
  DeleteBot,
  ListAgentCLIs,
  ListBots,
} from "../../../wailsjs/go/main/App";
import { focusSession } from "@/lib/sessions";
import { Button } from "@/components/ui/button";
import { WithTooltip } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import {
  SIDEBAR_PROJECTS_STICKY_H,
  SIDEBAR_STICKY_SEAL,
} from "@/features/sidebar/sidebarLayout";
import { installedAdapters, type AgentCLIOption } from "@/features/teams/adapterLabels";

type BotRow = {
  id: string;
  name: string;
  purpose?: string;
  sessionId: string;
  color?: string;
};

/** Compact bots list for the sidebar. Full bot editor lands with later polish. */
export function BotsSection() {
  const [bots, setBots] = useState<BotRow[]>([]);

  const refresh = useCallback(() => {
    void ListBots().then((list) => setBots((list as BotRow[]) || []));
  }, []);

  useEffect(() => {
    refresh();
    const off = EventsOn("bots:changed", () => refresh());
    return () => off?.();
  }, [refresh]);

  const onCreate = async () => {
    const name = window.prompt("Bot name");
    if (!name?.trim()) return;
    const clis = ((await ListAgentCLIs()) as AgentCLIOption[]) || [];
    const adapters = installedAdapters(clis);
    let adapterId = "";
    try {
      adapterId = (await DefaultAdapterID()) || "";
    } catch {
      adapterId = "";
    }
    if (!adapterId && adapters[0]?.id) adapterId = adapters[0].id;
    if (adapters.length > 1) {
      const choices = adapters.map((a, i) => `${i + 1}) ${a.name || a.id}`).join("\n");
      const pick = window.prompt(`Agent for this bot:\n${choices}\n\nEnter number`, "1");
      const idx = Math.max(1, Number(pick) || 1) - 1;
      adapterId = adapters[Math.min(idx, adapters.length - 1)]?.id || adapterId;
    }
    const bot = await CreateBot({
      name: name.trim(),
      purpose: "",
      soul: "",
      adapterId,
    });
    if (bot?.sessionId) focusSession(bot.sessionId);
    refresh();
  };

  return (
    <div className="mt-1">
      <div
        className={cn(
          "sticky top-0 z-20 -mx-3 flex items-center bg-sidebar px-3",
          SIDEBAR_PROJECTS_STICKY_H,
          SIDEBAR_STICKY_SEAL
        )}
      >
        <div className="flex min-w-0 flex-1 items-center gap-1 px-1">
          <div className="min-w-0 flex-1 px-1.5 text-[12px] leading-none text-muted-foreground">
            Bots
          </div>
          <WithTooltip label="New bot">
            <Button
              size="icon"
              variant="ghost"
              className="size-7 shrink-0 text-muted-foreground opacity-75"
              onClick={() => void onCreate()}
            >
              <Plus className="size-4" />
            </Button>
          </WithTooltip>
        </div>
      </div>
      {bots.length === 0 ? (
        <button
          type="button"
          className="mt-0.5 flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-[13px] leading-snug text-muted-foreground hover:bg-sidebar-accent/50 hover:text-sidebar-foreground"
          onClick={() => void onCreate()}
        >
          <Plus className="size-4 shrink-0 opacity-60" />
          <span>New bot</span>
        </button>
      ) : (
        <div className="mt-0.5 space-y-0.5">
          {bots.map((bot) => (
            <div
              key={bot.id}
              className="group relative flex w-full items-center rounded-lg pr-1 text-[13px] leading-snug text-muted-foreground hover:bg-sidebar-accent/35 hover:text-sidebar-foreground"
            >
              <button
                type="button"
                className="flex min-w-0 flex-1 items-center gap-2.5 px-2.5 py-1.5 text-left"
                onClick={() => focusSession(bot.sessionId)}
              >
                <span
                  className="size-2.5 shrink-0 rounded-[3px]"
                  style={{ background: bot.color || "#5B8DEF" }}
                  aria-hidden
                />
                <span className="min-w-0 truncate">{bot.name}</span>
              </button>
              <button
                type="button"
                className="absolute right-1 top-1/2 hidden -translate-y-1/2 px-1.5 text-[11px] text-muted-foreground group-hover:inline hover:text-destructive"
                onClick={() => void DeleteBot(bot.id).then(refresh)}
              >
                Remove
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
