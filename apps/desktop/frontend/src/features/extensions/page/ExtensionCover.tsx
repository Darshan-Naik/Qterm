import { useState } from "react";
import { Puzzle } from "lucide-react";
import { cn } from "@/lib/utils";

/** Its first screenshot, or a plain tile when it has none (or it can't load). */
export function ExtensionCover({ src, className }: { src: string | undefined; className?: string }) {
  const [failed, setFailed] = useState<string | null>(null);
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
        <div className="flex h-full w-full items-center justify-center">
          <Puzzle className="size-7 text-muted-foreground/25" />
        </div>
      )}
    </div>
  );
}
