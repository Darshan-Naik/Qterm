import { NotchOrb } from "./NotchOrb";
import { notchApi } from "./notchApi";
import { TONE_COLOR } from "./notchView";
import type { NotchBot } from "./types";

/** A bot, and how many of its jobs are waiting or under way. */
export function NotchBotChip({ bot }: { bot: NotchBot }) {
  const tone = bot.waiting > 0 ? "waiting" : bot.running > 0 ? "running" : "idle";
  return (
    <button
      type="button"
      onClick={() => notchApi.openSession(bot.sessionId)}
      className="flex items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] text-white/80 transition-colors data-[lit]:bg-white/15 data-[lit]:text-white"
    >
      <NotchOrb tone={tone} color={bot.color || "rgb(255 255 255 / 0.6)"} size={12} />
      <span className="max-w-24 truncate">{bot.name}</span>
      {tone !== "idle" ? (
        <span className="text-[10px] tabular-nums" style={{ color: TONE_COLOR[tone] }}>
          {bot.waiting || bot.running}
        </span>
      ) : null}
    </button>
  );
}
