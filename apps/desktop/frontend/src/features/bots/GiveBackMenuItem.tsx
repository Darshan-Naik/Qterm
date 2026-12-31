import { Bot } from "lucide-react";
import { ContextMenuItem } from "@/components/ui/context-menu";
import { useBots } from "@/queries";
import { useUI } from "@/store/ui";
import { botActions } from "./botActions";
import type { BotRowData } from "./types";

/** On a session or team a bot started and handed over: let it have it again. Nothing for any other. */
export function GiveBackMenuItem({ sessionId }: { sessionId: string | undefined }) {
  const botId = useUI((s) => {
    const run = s.sessions.find((x) => x.id === sessionId)?.botRun;
    return run && !run.readOnly ? run.botId : undefined;
  });
  const { data } = useBots();
  const bot = botId ? (data as BotRowData[] | undefined)?.find((b) => b.id === botId) : undefined;
  if (!bot || !sessionId) return null;
  return (
    <ContextMenuItem onClick={() => void botActions.setRunAccess(sessionId, true)}>
      <Bot className="size-3.5 opacity-70" />
      Let {bot.name} manage it
    </ContextMenuItem>
  );
}
