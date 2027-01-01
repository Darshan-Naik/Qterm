import type { ComponentProps } from "react";
import { BotAvatar } from "bot-avatars";
import type { BotMood, BotPose } from "./botPose";
import { mascotFor } from "./mascots";

type PlushProps = Partial<ComponentProps<typeof BotAvatar>>;

// Awake and calm: looks around and blinks, without the library's own jumps.
const CALM: PlushProps = { state: "default", jumpEvery: 0 };
const ASLEEP: PlushProps = { state: "sleeping", jumpEvery: 0 };

const POSES: Record<BotPose, PlushProps> = {
  idle: ASLEEP,
  thinking: CALM,
  searching: { ...CALM, glasses: "round" },
  command: { ...CALM, glasses: "shades" },
  using: { ...CALM, headphones: true },
  working: CALM,
  "needs-you": { state: "default", jumpEvery: 2, jumpSpin: 0 },
  error: {
    state: "default",
    jumpEvery: 2,
    jumpHeight: 40,
    jumpSpin: 2,
    jumpSquashEase: "bouncy",
    jumpRiseEase: "bouncy",
  },
};

// Moods, in what the characters can show: a smile, how they hop, how they
// hold their head, what they wear.
const MOODS: Record<BotMood, PlushProps> = {
  happy: { state: "working", face: "mouth", speed: 0.8 },
  excited: { state: "working", face: "mouth", speed: 1.8 },
  celebrating: {
    state: "default",
    face: "mouth",
    hat: "party",
    jumpEvery: 1.5,
    jumpHeight: 40,
    jumpSpin: 2,
    jumpSquashEase: "bouncy",
    jumpRiseEase: "bouncy",
    whirl: 1,
  },
  proud: { ...CALM, face: "mouth", hat: "crown", bowTie: true },
  // Hopping gently. No smile: the bow tie would cover it.
  grateful: { state: "working", face: "eyes", speed: 0.6, bowTie: true },
  // Tumbling from side to side.
  playful: {
    state: "default",
    face: "mouth",
    jumpEvery: 1.4,
    jumpLean: 24,
    jumpSquashEase: "bouncy",
    jumpRiseEase: "bouncy",
  },
  // Startled straight up into the air.
  surprised: {
    state: "default",
    face: "eyes",
    jumpEvery: 1.2,
    jumpHeight: 44,
    jumpSpin: 0,
    jumpStretch: 2,
  },
  // Head tipped up and to one side.
  curious: { ...CALM, pose: { pitch: 0.18, roll: 0.26 } },
  // Tipped the other way, peering through its glasses.
  confused: { ...CALM, glasses: "round", pose: { yaw: -0.3, roll: -0.3 } },
  focused: { ...CALM, glasses: "square", turn: 0 },
  creative: { ...CALM, face: "mouth", hat: "beret" },
  cool: { ...CALM, glasses: "shades", turn: 0.5 },
  relaxed: { ...CALM, face: "mouth", hat: "beanie", headphones: true, speed: 0.6 },
  // Glancing about, quickly.
  worried: { ...CALM, speed: 2.4, turn: 1.8 },
  // Looking down and away.
  sorry: { ...CALM, pose: { yaw: 0.45, pitch: -0.25 } },
  // Head hung, everything slowed.
  sad: { ...CALM, speed: 0.5, pose: { pitch: -0.32 } },
  sleepy: ASLEEP,
};

export type PlushFaceProps = {
  bot: { name: string; icon?: string | null };
  size: number;
  pose?: BotPose;
  mood?: string | null;
  /** Extension override merged over the built-in look. */
  override?: Record<string, unknown>;
  /** A portrait, or Motion is off: drawn at rest. */
  still: boolean;
  /** Not drawn again for now: still, or nodded off. */
  paused: boolean;
  speed: number;
  followPointer?: boolean;
};

/** The built-in animated character. Lazy: loaded with the face renderer. */
export default function PlushFace({
  bot,
  size,
  pose,
  mood,
  override,
  still,
  paused,
  speed,
  followPointer,
}: PlushFaceProps) {
  // A mood this build doesn't know leaves the face as it was.
  const builtIn: PlushProps = mood ? (MOODS[mood as BotMood] ?? CALM) : pose ? POSES[pose] : CALM;
  const look: PlushProps = override ? { ...builtIn, ...(override as PlushProps) } : builtIn;
  return (
    <BotAvatar
      // Remounted when it comes to rest, so it rests in its resting pose
      // rather than frozen mid-hop.
      key={still ? "rest" : "live"}
      type={mascotFor(bot)}
      size={size}
      {...look}
      speed={(look.speed ?? 1) * speed}
      paused={paused}
      // A click belongs to the row or bubble the face sits in.
      interactive={!!followPointer && !still}
      aria-hidden
    />
  );
}
