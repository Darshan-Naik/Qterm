import { useState } from "react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { ExtensionFrame } from "./ExtensionFrame";

export function ExtensionPopover({
  extensionId,
  entry,
  title,
  width = 320,
  height = 160,
  open,
  onOpenChange,
  trigger,
  context,
}: {
  extensionId: string;
  entry: string;
  title: string;
  width?: number;
  height?: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  trigger: React.ReactNode;
  context?: Record<string, unknown>;
}) {
  const [frameHeight, setFrameHeight] = useState(height);

  return (
    <Popover modal={false} open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger asChild>{trigger}</PopoverTrigger>
      <PopoverContent
        align="end"
        side="bottom"
        sideOffset={6}
        className={cn("overflow-hidden p-0")}
        style={{ width, maxWidth: "min(100vw - 2rem, 28rem)" }}
        onOpenAutoFocus={(e) => e.preventDefault()}
      >
        <div className="border-b border-border/40 px-3 py-2">
          <div className="truncate text-[12.5px] font-medium">{title}</div>
        </div>
        <ExtensionFrame
          extensionId={extensionId}
          entry={entry}
          context={context}
          minHeight={height}
          onHeight={setFrameHeight}
          className="block"
        />
        <span className="sr-only">{frameHeight}px</span>
      </PopoverContent>
    </Popover>
  );
}
