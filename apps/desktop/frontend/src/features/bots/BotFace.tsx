import { cn } from "@/lib/utils";

const MOOD_GLYPH: Record<string, string> = {
  happy: "◡̈",
  excited: "✦",
  celebrating: "★",
  proud: "◠",
  curious: "?",
  focused: "◉",
  cool: "◠‿◠",
  sad: "︵",
  sleepy: "zzz",
};

/** Quiet face chip for a bot’s temporary mood / live activity. */
export function BotFace({
  mood,
  until,
  liveCount = 0,
  color,
  className,
}: {
  mood?: string | null;
  until?: number | null;
  liveCount?: number;
  color?: string;
  className?: string;
}) {
  const now = Date.now();
  const activeMood = until && until > now ? mood || "" : "";
  const glyph = activeMood ? MOOD_GLYPH[activeMood] || "•" : liveCount > 0 ? "◉" : "○";
  const label = activeMood || (liveCount > 0 ? "Working" : "Idle");

  return (
    <span
      className={cn(
        "inline-flex size-5 shrink-0 items-center justify-center rounded-[4px] text-[10px] leading-none",
        className
      )}
      style={{
        background: color ? `${color}33` : "hsl(var(--muted))",
        color: color || "hsl(var(--muted-foreground))",
      }}
      title={label}
      aria-label={label}
    >
      {glyph}
    </span>
  );
}
