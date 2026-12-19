import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { ExtensionCover } from "./ExtensionCover";

const ARROW =
  "absolute top-1/2 inline-flex size-7 -translate-y-1/2 items-center justify-center rounded-full bg-popover/80 text-foreground opacity-0 shadow-sm transition-opacity hover:bg-popover focus-visible:opacity-100 group-hover:opacity-100";

/** Every screenshot: one large, the rest as thumbnails to pick from. */
export function ExtensionGallery({ screenshots }: { screenshots: string[] }) {
  const [index, setIndex] = useState(0);
  const shown = Math.min(index, screenshots.length - 1);
  const step = (by: number) => setIndex((shown + by + screenshots.length) % screenshots.length);
  return (
    <div className="flex flex-col gap-2">
      <div className="group relative overflow-hidden rounded-lg border border-border/60 bg-muted/30">
        <img
          key={screenshots[shown]}
          src={screenshots[shown]}
          alt=""
          draggable={false}
          className="max-h-[44vh] w-full object-contain"
        />
        {screenshots.length > 1 ? (
          <>
            <button type="button" aria-label="Previous screenshot" onClick={() => step(-1)} className={cn(ARROW, "left-2")}>
              <ChevronLeft className="size-4" />
            </button>
            <button type="button" aria-label="Next screenshot" onClick={() => step(1)} className={cn(ARROW, "right-2")}>
              <ChevronRight className="size-4" />
            </button>
          </>
        ) : null}
      </div>
      {screenshots.length > 1 ? (
        <div className="flex gap-2 overflow-x-auto pb-1">
          {screenshots.map((src, i) => (
            <button
              key={src}
              type="button"
              aria-label={`Screenshot ${i + 1}`}
              aria-pressed={i === shown}
              onClick={() => setIndex(i)}
              className={cn(
                "shrink-0 overflow-hidden rounded-md border transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                i === shown ? "border-primary" : "border-border/60 opacity-70 hover:opacity-100",
              )}
            >
              <ExtensionCover src={src} className="h-14 w-24" />
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
