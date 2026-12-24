import { BellOff, CalendarClock, CircleStop, Eye, EyeOff, MessagesSquare, Pencil, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { ContextMenuContent, ContextMenuItem, ContextMenuSeparator } from "@/components/ui/context-menu";
import { openSessionSchedule } from "@/features/automations/AutomationsHost";
import { PutAwayBotBubble, SetBotShowBubble, ShowBotBubbleNow } from "@/features/bot-overlay";
import { errorMessage } from "@/lib/errorMessage";
import { botActions } from "./botActions";
import type { BotRowData } from "./types";

/** What a bot's row offers on right-click. */
export function BotRowMenu({
  bot,
  liveJobs,
  putAway,
  onOpen,
  onEdit,
  onBubbleChange,
}: {
  bot: BotRowData;
  liveJobs: number;
  /** Its face is hidden until the bot needs the user. */
  putAway: boolean;
  onOpen: () => void;
  onEdit: () => void;
  onBubbleChange: () => void;
}) {
  const setBubble = (run: () => Promise<unknown>) =>
    void run()
      .then(onBubbleChange)
      .catch((e: unknown) => toast.error(errorMessage(e, "Could not change the bubble")));

  return (
    <ContextMenuContent className="w-48">
      <ContextMenuItem onClick={onOpen}>
        <MessagesSquare className="size-3.5 opacity-70" />
        Open
      </ContextMenuItem>
      <ContextMenuItem onClick={onEdit}>
        <Pencil className="size-3.5 opacity-70" />
        Edit…
      </ContextMenuItem>
      <ContextMenuItem onClick={() => openSessionSchedule({ sessionId: bot.sessionId, fresh: true })}>
        <CalendarClock className="size-3.5 opacity-70" />
        New schedule…
      </ContextMenuItem>
      {bot.showBubble === true ? (
        <>
          {putAway ? (
            <ContextMenuItem onClick={() => setBubble(() => ShowBotBubbleNow(bot.id))}>
              <Eye className="size-3.5 opacity-70" />
              Show bubble now
            </ContextMenuItem>
          ) : (
            <ContextMenuItem onClick={() => setBubble(() => PutAwayBotBubble(bot.id, true))}>
              <BellOff className="size-3.5 opacity-70" />
              Hide until needed
            </ContextMenuItem>
          )}
          <ContextMenuItem onClick={() => setBubble(() => SetBotShowBubble(bot.id, false))}>
            <EyeOff className="size-3.5 opacity-70" />
            Hide bubble
          </ContextMenuItem>
        </>
      ) : (
        <ContextMenuItem onClick={() => setBubble(() => SetBotShowBubble(bot.id, true))}>
          <Eye className="size-3.5 opacity-70" />
          Show bubble
        </ContextMenuItem>
      )}
      {liveJobs > 0 ? (
        <ContextMenuItem onClick={() => void botActions.stopAll(bot, liveJobs)}>
          <CircleStop className="size-3.5 opacity-70" />
          Stop all jobs…
        </ContextMenuItem>
      ) : null}
      <ContextMenuSeparator />
      <ContextMenuItem
        className="text-destructive focus:bg-destructive/10 focus:text-destructive"
        onClick={() => void botActions.deleteBot(bot)}
      >
        <Trash2 className="size-3.5 opacity-70" />
        Delete…
      </ContextMenuItem>
    </ContextMenuContent>
  );
}
