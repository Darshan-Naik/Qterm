import { useCallback, useEffect, useState } from "react";
import { EventsOn } from "../../../wailsjs/runtime/runtime";
import { CreateBot, DeleteBot, ListBots } from "../../../wailsjs/go/main/App";
import { focusSession } from "@/lib/sessions";
import { Button } from "@/components/ui/button";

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
    const bot = await CreateBot({
      name: name.trim(),
      purpose: "",
      soul: "",
      adapterId: "claude",
    });
    if (bot?.sessionId) focusSession(bot.sessionId);
    refresh();
  };

  if (bots.length === 0) {
    return (
      <div className="px-3 py-2">
        <Button variant="ghost" size="sm" className="h-7 w-full justify-start text-[12px]" onClick={() => void onCreate()}>
          New bot
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-0.5 px-2 py-1">
      <div className="flex items-center justify-between px-1 pb-1">
        <span className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Bots</span>
        <Button variant="ghost" size="sm" className="h-6 px-1.5 text-[11px]" onClick={() => void onCreate()}>
          New
        </Button>
      </div>
      {bots.map((bot) => (
        <div
          key={bot.id}
          className="group flex items-center gap-2 rounded-md px-2 py-1.5 text-[12.5px] hover:bg-muted/40"
        >
          <button
            type="button"
            className="min-w-0 flex-1 truncate text-left"
            onClick={() => focusSession(bot.sessionId)}
          >
            <span
              className="mr-2 inline-block h-2 w-2 rounded-full"
              style={{ background: bot.color || "#5B8DEF" }}
            />
            {bot.name}
          </button>
          <button
            type="button"
            className="hidden text-[11px] text-muted-foreground group-hover:inline hover:text-destructive"
            onClick={() => void DeleteBot(bot.id).then(refresh)}
          >
            Remove
          </button>
        </div>
      ))}
    </div>
  );
}
