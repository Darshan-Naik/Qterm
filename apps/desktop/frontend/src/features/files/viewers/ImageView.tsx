import { useState } from "react";
import { cn } from "@/lib/utils";

/** An image fitted to the pane; click toggles actual size. */
export function ImageView({ url, name, onSize }: { url: string; name: string; onSize?: (w: number, h: number) => void }) {
  const [actual, setActual] = useState(false);
  return (
    <div
      className={cn(
        "flex h-full min-h-0 w-full overflow-auto p-4",
        actual ? "items-start justify-start" : "items-center justify-center",
      )}
    >
      <img
        src={url}
        alt={name}
        draggable={false}
        onLoad={(e) => onSize?.(e.currentTarget.naturalWidth, e.currentTarget.naturalHeight)}
        onClick={() => setActual((v) => !v)}
        className={cn(
          "rounded-sm",
          actual ? "max-w-none cursor-zoom-out" : "max-h-full max-w-full cursor-zoom-in object-contain",
        )}
        style={{
          // A neutral check behind transparent pixels, from the theme's own greys.
          backgroundImage:
            "conic-gradient(var(--muted) 25%, transparent 0 50%, var(--muted) 0 75%, transparent 0)",
          backgroundSize: "16px 16px",
        }}
      />
    </div>
  );
}
