import { lazy, Suspense, useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import { useMotionLevel } from "@/lib/motion";
import { resolveBotFaceImage } from "@/features/extensions/bots";
import { BOT_SLEEPS_AFTER_MS, type BotPose } from "./botPose";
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
  /** ms epoch of the user's last prompt; idle faces sleep a while after it. */
  lastPromptAt?: number | null;
  /** A mood the bot put on itself, until `until` (ms epoch). */
  expression?: { mood?: string; until?: number } | null;
};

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
 * itself shows instead of its pose while it lasts, except needs-you. Motion
 * set to reduced slows it, off holds it still; off screen it stops drawing.
 */
export function BotFace({ bot, size = 20, tone, pose, followPointer, className }: BotFaceProps) {
  const motion = useMotionLevel();
  const { faces, looks } = useExtensionBotFaces();
  const extRef = parseExtensionFaceIcon(bot.icon);
  const extFace = extRef
    ? faces.find((f) => f.extensionId === extRef.extensionId && f.id === extRef.faceId)
    : undefined;

  const sleepsAt = bot.lastPromptAt ? bot.lastPromptAt + BOT_SLEEPS_AFTER_MS : null;
  const moodUntil = pose === undefined ? null : (bot.expression?.until ?? null);
  const [, setTick] = useState(0);
  // Redraw at each moment the face changes by the clock alone: a mood
  // wearing off, an idle bot dozing off.
  useEffect(() => {
    const now = Date.now();
    const next = [moodUntil, pose === "idle" ? sleepsAt : null]
      .filter((at): at is number => at !== null && at > now)
      .sort((a, b) => a - b)[0];
    if (next === undefined) return;
    const timer = window.setTimeout(() => setTick((n) => n + 1), Math.min(next - now + 50, 2_147_483_647));
    return () => window.clearTimeout(timer);
  }, [pose, sleepsAt, moodUntil]);

  const now = Date.now();
  const mood =
    pose !== "needs-you" && moodUntil !== null && now < moodUntil ? (bot.expression?.mood ?? null) : null;
  const asleep = pose === "idle" && sleepsAt !== null && now >= sleepsAt;
  const still = motion === "off" || pose === undefined;
  // What the face shows, by name: what extension images and looks key on.
  const showing = mood ?? (asleep ? "sleeping" : (pose ?? null));
  const override = showing ? (mood ? looks.moods[showing] : looks.poses[showing]) : undefined;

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
          src={resolveBotFaceImage(extFace, still ? undefined : (showing ?? undefined))}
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
          asleep={asleep}
          override={override}
          still={still}
          speed={motion === "reduced" ? 0.5 : 1}
          followPointer={followPointer}
        />
      </Suspense>
    </span>
  );
}
