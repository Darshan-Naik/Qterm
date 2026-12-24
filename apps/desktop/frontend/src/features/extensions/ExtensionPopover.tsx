import { useCallback, useState, type ReactNode } from "react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { WithTooltip } from "@/components/ui/tooltip";
import { ExtensionFrame } from "./ExtensionFrame";

const MIN_HEIGHT = 60;
const MAX_HEIGHT = 720;

/** One of an extension's pages beside its bar item. The page may ask for a new height as it settles. */
export function ExtensionPopover({
  extensionId,
  entry,
  width = 320,
  height = 240,
  open,
  onOpenChange,
  trigger,
  tooltip,
  context,
  side = "bottom",
  align = "end",
}: {
  extensionId: string;
  entry: string;
  width?: number;
  height?: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  trigger: ReactNode;
  tooltip?: string;
  context?: Record<string, unknown>;
  side?: "top" | "bottom";
  align?: "start" | "end";
}) {
  const [frameHeight, setFrameHeight] = useState(height);
  const onHeight = useCallback(
    (next: number) => setFrameHeight(Math.min(MAX_HEIGHT, Math.max(MIN_HEIGHT, next))),
    []
  );

  return (
    <Popover modal={false} open={open} onOpenChange={onOpenChange}>
      <WithTooltip label={tooltip} side={side} disabled={open}>
        <PopoverTrigger asChild>{trigger}</PopoverTrigger>
      </WithTooltip>
      <PopoverContent
        align={align}
        side={side}
        sideOffset={6}
        className="max-h-none w-auto overflow-y-auto p-0"
        onOpenAutoFocus={(e) => e.preventDefault()}
      >
        <div style={{ width, height: frameHeight, maxWidth: "calc(100vw - 2rem)" }}>
          <ExtensionFrame
            extensionId={extensionId}
            entry={entry}
            context={context}
            minHeight={MIN_HEIGHT}
            onHeight={onHeight}
            fill
            className="h-full"
          />
        </div>
      </PopoverContent>
    </Popover>
  );
}
