import { Bot } from "lucide-react";
import { NOTCH_COLORS } from "./notchTokens";
import type { NotchBot } from "./types";

type NotchBotChipProps = {
  bot: NotchBot;
  onOpen: (sessionId: string) => void;
};

/** A bot in the hub with its waiting or running job count. */
export function NotchBotChip({ bot, onOpen }: NotchBotChipProps) {
  return (
    <button
      type="button"
      onClick={() => onOpen(bot.sessionId)}
      className="flex cursor-pointer items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.05] px-2.5 py-1 text-[11px] text-white/80 transition-colors hover:bg-white/[0.12] hover:text-white"
    >
      <span className="size-1.5 shrink-0 rounded-full" style={{ backgroundColor: bot.color || NOTCH_COLORS.bot }} />
      <Bot className="size-3 text-white/55" />
      <span className="max-w-[90px] truncate">{bot.name}</span>
      {bot.waiting > 0 ? (
        <span className="rounded-full bg-[#f59e0b]/25 px-1.5 font-mono text-[10px] text-[#fbbf24]">{bot.waiting}</span>
      ) : bot.running > 0 ? (
        <span className="rounded-full bg-[#60a5fa]/25 px-1.5 font-mono text-[10px] text-[#93c5fd]">{bot.running}</span>
      ) : null}
    </button>
  );
}
