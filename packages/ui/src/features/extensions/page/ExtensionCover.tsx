import { useState } from "react";
import { Puzzle } from "lucide-react";
import { cn } from "@/lib/utils";
import { coverLook } from "./coverLook";

/** Its first screenshot, or a tile with its letter when it has none (or it can't load). */
export function ExtensionCover({
  src,
  name = "",
  className,
}: {
  src: string | undefined;
  name?: string;
  className?: string;
}) {
  const [failed, setFailed] = useState<string | null>(null);
  const { letter, hue } = coverLook(name);
  return (
    <div className={cn("relative overflow-hidden bg-muted/30", className)}>
      {src && failed !== src ? (
        <img
          src={src}
          alt=""
          loading="lazy"
          draggable={false}
          onError={() => setFailed(src)}
          className="h-full w-full object-cover object-top"
        />
      ) : (
        <div
          className="flex h-full w-full items-center justify-center"
          style={letter ? { background: `linear-gradient(135deg, hsl(${hue} 45% 55% / 0.14), transparent 70%)` } : undefined}
        >
          {letter ? (
            <span
              aria-hidden
              className="select-none text-xl font-semibold"
              style={{ color: `hsl(${hue} 40% 55% / 0.6)` }}
            >
              {letter}
            </span>
          ) : (
            <Puzzle className="size-6 text-muted-foreground/70" />
          )}
        </div>
      )}
    </div>
  );
}
