import { BotFace } from "@/features/bots/BotFace";
import { botPose } from "@/features/bots/botPose";
import { BotUnread } from "@/features/bots/BotUnread";
import { cn } from "@/lib/utils";
import { snapshotFaceBot } from "./snapshotFaceBot";
import type { BotOverlaySnapshot } from "./types";
import { useBotSessionAnim } from "./useBotSessionAnim";

/** One bot in the picker: face, name, what it's up to, and its number key. */
export function BotPickerRow({
  bot,
  index,
  active,
  onHover,
  onPick,
}: {
  bot: BotOverlaySnapshot;
  index: number;
  active: boolean;
  onHover: () => void;
  onPick: () => void;
}) {
  const { status: anim, failed } = useBotSessionAnim(bot.sessionId || "");
  const status =
    bot.needsYouJobs > 0
      ? `${bot.needsYouJobs} ${bot.needsYouJobs === 1 ? "needs" : "need"} you`
      : bot.liveJobs > 0
        ? `${bot.liveJobs} running`
        : bot.purpose || "";
  return (
    <button
      type="button"
      role="option"
      aria-selected={active}
      onPointerMove={onHover}
      onClick={onPick}
      className={cn(
        "flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left outline-none transition-colors",
        active ? "bg-accent text-accent-foreground" : "text-foreground"
      )}
    >
      <BotFace
        bot={snapshotFaceBot(bot)}
        pose={botPose({ session: anim, failed, live: bot.liveJobs, needsYou: bot.needsYouJobs })}
        size={26}
      />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-sm font-medium leading-tight">{bot.name}</span>
        {status ? (
          <span
            className={cn(
              "truncate text-meta leading-tight",
              bot.needsYouJobs > 0 ? "text-status-waiting" : "text-muted-foreground"
            )}
          >
            {status}
          </span>
        ) : null}
      </span>
      <BotUnread count={bot.unread} />
      {index < 9 ? (
        <kbd className="shrink-0 rounded border border-border/70 px-1 font-mono text-micro text-muted-foreground">
          {index + 1}
        </kbd>
      ) : null}
    </button>
  );
}
