import { BotFace, type BotFaceBot } from "./BotFace";
import { useBotLive } from "./useBotLive";

/** A bot's face showing what it is doing and the mood it is in, for places that show no more of it. */
export function LiveBotFace({
  bot,
  size,
}: {
  bot: BotFaceBot & { id: string; sessionId?: string };
  size?: number;
}) {
  return <BotFace bot={bot} pose={useBotLive(bot).pose} size={size} />;
}
