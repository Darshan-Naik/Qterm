import { PanelsTopLeft } from "lucide-react";
import { WithTooltip } from "@/components/ui/tooltip";
import { createDeviceFlag } from "@/lib/deviceFlag";
import { cn } from "@/lib/utils";
import { useExtensionChatParts } from "./chatParts";
import { ExtensionBoundary } from "./ExtensionBoundary";
import { ExtensionFrame } from "./ExtensionFrame";

const timelineOff = createDeviceFlag("qterm.extensionTimelineOff", false);

/**
 * An extension's own drawing of the conversation, laid over the app's. The
 * app's stays mounted underneath, its scroll position, find and approvals
 * untouched, and one click shows it again.
 */
export function ExtensionChatTimeline({ sessionId }: { sessionId: string }) {
  const { timeline } = useExtensionChatParts();
  const off = timelineOff.useValue();
  if (!timeline) return null;
  return (
    <>
      {off ? null : (
        <div className="absolute inset-0 z-20 bg-chat" data-extension-timeline={timeline.extensionId}>
          <ExtensionBoundary extensionId={timeline.extensionId}>
            <ExtensionFrame
              extensionId={timeline.extensionId}
              entry={timeline.entry}
              kind="chat-timeline"
              viewId="timeline"
              title={timeline.title}
              params={{ sessionId }}
            />
          </ExtensionBoundary>
        </div>
      )}
      <WithTooltip label={off ? `Show ${timeline.title}` : "Show the app's own view"} side="bottom">
        <button
          type="button"
          onClick={timelineOff.toggle}
          aria-pressed={!off}
          className={cn(
            "absolute right-3 top-2 z-30 inline-flex h-6 items-center gap-1 rounded-md border border-border/60 bg-chat/90 px-1.5 text-[11px] text-muted-foreground backdrop-blur transition-colors hover:text-foreground",
            !off && "text-foreground",
          )}
        >
          <PanelsTopLeft className="size-3" />
          {timeline.title}
        </button>
      </WithTooltip>
    </>
  );
}
