import { useUI } from "@/store/ui";
import { BotFace, type BotFaceBot } from "./BotFace";
import { botPoseTone, deriveBotPose } from "./botPose";

/** A bot's live face in a list row: its session's activity and its jobs. */
export function BotListFace({
  bot,
  sessionId,
  liveJobs,
  needsYou,
  size = 22,
}: {
  bot: BotFaceBot;
  sessionId: string;
  liveJobs: number;
  needsYou: boolean;
  size?: number;
}) {
  const session = useUI((s) => s.paneAnimations[sessionId]);
  const pose = deriveBotPose({ session, liveJobs, needsYou });
  return <BotFace bot={bot} pose={pose} tone={botPoseTone(pose)} size={size} />;
}
