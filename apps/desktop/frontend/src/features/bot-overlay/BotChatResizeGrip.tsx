import type { PointerEvent as ReactPointerEvent } from "react";
import { cn } from "@/lib/utils";
import { EndBotChatResize, StartBotChatResize } from "./botOverlayApi";

/** A bottom corner of the bot chat popover that resizes it; the app follows the cursor. */
export function BotChatResizeGrip({ botID, corner }: { botID: string; corner: "left" | "right" }) {
  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    void StartBotChatResize(botID, corner);
  };
  const end = () => void EndBotChatResize();
  // It reaches from the clear strip round the card to just inside its corner, where the mark is.
  return (
    <div
      aria-hidden
      onPointerDown={onPointerDown}
      onPointerUp={end}
      onPointerCancel={end}
      onLostPointerCapture={end}
      className={cn(
        "group/grip absolute bottom-1 z-20 flex size-6 items-end",
        corner === "left" ? "left-1 cursor-nesw-resize justify-start" : "right-1 cursor-nwse-resize justify-end"
      )}
    >
      <span
        className={cn(
          "mb-3.5 size-2 border-b-2 border-muted-foreground/40 transition-colors group-hover/grip:border-foreground/70",
          corner === "left" ? "ml-3.5 rounded-bl-[5px] border-l-2" : "mr-3.5 rounded-br-[5px] border-r-2"
        )}
      />
    </div>
  );
}
