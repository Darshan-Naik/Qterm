import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";
import { ExtensionBarItemFace } from "./ExtensionBarItemFace";
import { BAR_BUTTON_CLASS, BAR_CHIP_CLASS, hasLabel, TONE_COLOR, type ExtensionBarEntry } from "./barItems";

/** The button itself: an icon, or a chip once the extension gave it text. */
export function ExtensionBarButton({
  entry,
  active,
  className,
  ...props
}: ComponentProps<"button"> & { entry: ExtensionBarEntry; active?: boolean }) {
  const { runtime } = entry;
  return (
    <button
      type="button"
      aria-label={entry.item.title}
      data-extension-item={entry.key}
      className={cn(
        hasLabel(runtime) ? BAR_CHIP_CLASS : BAR_BUTTON_CLASS,
        runtime?.segments?.length && "gap-2",
        active && "bg-accent text-accent-foreground",
        className
      )}
      style={runtime?.tone ? { color: TONE_COLOR[runtime.tone] } : undefined}
      {...props}
    >
      <ExtensionBarItemFace entry={entry} />
    </button>
  );
}
