import { cn } from "@/lib/utils";

/** Quiet circular face. Mood is a soft expression, not a sticker dump. */
export function BotFace({
  color,
  mood,
  needsYou,
  liveJobs,
  size = 56,
  className,
}: {
  color: string;
  mood?: string;
  needsYou?: boolean;
  liveJobs?: number;
  size?: number;
  className?: string;
}) {
  const eyes = eyesFor(mood);
  const mouth = mouthFor(mood);

  return (
    <div
      className={cn("relative select-none", className)}
      style={{ width: size, height: size }}
      aria-hidden
    >
      <div
        className={cn(
          "flex size-full items-center justify-center rounded-full shadow-md ring-1 ring-black/10",
          needsYou && "animate-pulse",
        )}
        style={{ background: color || "#5B8DEF" }}
      >
        <svg viewBox="0 0 64 64" className="size-[70%] text-white/95" fill="currentColor">
          <circle cx={eyes.left} cy={eyes.y} r={eyes.r} />
          <circle cx={eyes.right} cy={eyes.y} r={eyes.r} />
          <path d={mouth} fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
        </svg>
      </div>
      {liveJobs && liveJobs > 0 ? (
        <span className="absolute -right-0.5 -top-0.5 flex size-4 items-center justify-center rounded-full bg-background text-[9px] font-medium text-foreground ring-1 ring-border">
          {liveJobs > 9 ? "9+" : liveJobs}
        </span>
      ) : null}
    </div>
  );
}

function eyesFor(mood?: string) {
  switch (mood) {
    case "sleepy":
      return { left: 22, right: 42, y: 28, r: 2.2 };
    case "curious":
      return { left: 22, right: 42, y: 26, r: 3.4 };
    case "focused":
      return { left: 22, right: 42, y: 27, r: 2.6 };
    default:
      return { left: 22, right: 42, y: 27, r: 3 };
  }
}

function mouthFor(mood?: string): string {
  switch (mood) {
    case "happy":
    case "proud":
    case "celebrating":
    case "excited":
      return "M22 40 Q32 48 42 40";
    case "sad":
      return "M22 44 Q32 38 42 44";
    case "cool":
      return "M24 42 L40 42";
    case "sleepy":
      return "M26 42 Q32 44 38 42";
    case "curious":
      return "M28 42 Q32 46 36 42";
    case "focused":
      return "M26 43 L38 43";
    default:
      return "M24 42 Q32 46 40 42";
  }
}
