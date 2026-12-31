import { lazy, Suspense, useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import { useMotionLevel } from "@/lib/motion";
import { resolveBotFaceImage } from "@/features/extensions/bots";
import { poseNeedsUser, type BotPose } from "./botPose";
import { parseExtensionFaceIcon } from "./botFaceIcon";
import { useExtensionBotFaces } from "./useExtensionBotFaces";

// The character renderer is heavy; it loads the first time a face is drawn.
const PlushFace = lazy(() => import("./PlushFace"));

export type BotFaceBot = {
  name: string;
  /** Saved face: a character type, or `ext:<extension>/<face>`. */
  icon?: string | null;
  /** Saved colour, used while the character loads. */
  color?: string | null;
  /** A mood the bot put on itself, until `until` (ms epoch). */
  expression?: { mood?: string; until?: number } | null;
};

/** How long a bot that has nothing to do moves before it holds still. */
const NOD_OFF_MS = 3_000;

function usePageVisible(): boolean {
  const [visible, setVisible] = useState(
    () => typeof document === "undefined" || document.visibilityState !== "hidden"
  );
  useEffect(() => {
    const onChange = () => setVisible(document.visibilityState !== "hidden");
    document.addEventListener("visibilitychange", onChange);
    return () => document.removeEventListener("visibilitychange", onChange);
  }, []);
  return visible;
}

export type BotFaceProps = {
  bot: BotFaceBot;
  /** px. */
  size?: number;
  /** A status colour for a ring round the face. The character keeps its colours. */
  tone?: string | null;
  /** What the bot is doing. Absent: a still portrait. */
  pose?: BotPose;
  /** Eyes and head follow the pointer (the bubble, hovered). */
  followPointer?: boolean;
  className?: string;
};

/**
 * A bot's face, the same wherever the bot is listed. A mood the bot put on
 * itself shows instead of its pose while it lasts, except over what the user has
 * to deal with. Asleep, it holds the pose: most bots sleep most of the day, and
 * a face that breathes is drawn thirty times a second for nobody. Motion set to
 * reduced slows it, off holds it still; off screen it stops drawing.
 */
export function BotFace({ bot, size = 20, tone, pose, followPointer, className }: BotFaceProps) {
  const motion = useMotionLevel();
  const pageVisible = usePageVisible();
  const { faces, looks } = useExtensionBotFaces();
  const extRef = parseExtensionFaceIcon(bot.icon);
  const extFace = extRef
    ? faces.find((f) => f.extensionId === extRef.extensionId && f.id === extRef.faceId)
    : undefined;

  const moodUntil = pose === undefined ? null : (bot.expression?.until ?? null);
  const [, setTick] = useState(0);
  // Drawn again as a mood wears off: nothing else changes then.
  useEffect(() => {
    const left = (moodUntil ?? 0) - Date.now();
    if (left <= 0) return;
    const timer = window.setTimeout(() => setTick((n) => n + 1), left + 50);
    return () => window.clearTimeout(timer);
  }, [moodUntil]);

  const mood =
    pose !== undefined && !poseNeedsUser(pose) && moodUntil !== null && Date.now() < moodUntil
      ? (bot.expression?.mood ?? null)
      : null;
  // What the face shows, by name: what extension images and looks key on.
  const showing = mood ?? pose ?? null;
  // An extension may still call the pose of a bot at rest "sleeping".
  const override = mood ? looks.moods[mood] : pose ? (looks.poses[pose] ?? (pose === "idle" ? looks.poses.sleeping : undefined)) : undefined;
  // An extension that gives sleep a look of its own keeps it moving.
  const dozes = showing === "idle" && !override && !followPointer;
  const [asleep, setAsleep] = useState(dozes);
  useEffect(() => {
    if (!dozes) {
      setAsleep(false);
      return;
    }
    const timer = window.setTimeout(() => setAsleep(true), NOD_OFF_MS);
    return () => window.clearTimeout(timer);
  }, [dozes]);
  const still = motion === "off" || pose === undefined;

  const frame = {
    width: size,
    height: size,
    ...(tone ? { boxShadow: `0 0 0 1.5px ${tone}` } : {}),
  };
  const shell = cn("relative flex shrink-0 items-center justify-center rounded-full", className);

  if (extFace) {
    return (
      <span aria-hidden data-bot-state={showing ?? "portrait"} className={shell} style={frame}>
        <img
          // At rest the resting image, so an animated one holds still.
          src={resolveBotFaceImage(extFace, still || !pageVisible ? undefined : (showing ?? undefined))}
          alt=""
          draggable={false}
          className="size-full rounded-full object-contain"
        />
      </span>
    );
  }

  return (
    <span aria-hidden data-bot-state={showing ?? "portrait"} className={shell} style={frame}>
      <Suspense
        fallback={
          <span
            className="size-[70%] rounded-full opacity-60"
            style={{ background: bot.color || "var(--color-muted-foreground)" }}
          />
        }
      >
        <PlushFace
          bot={bot}
          size={size}
          pose={pose}
          mood={mood}
          override={override}
          still={still}
          paused={still || !pageVisible || (dozes && asleep)}
          speed={motion === "reduced" ? 0.5 : 1}
          followPointer={followPointer}
        />
      </Suspense>
    </span>
  );
}
