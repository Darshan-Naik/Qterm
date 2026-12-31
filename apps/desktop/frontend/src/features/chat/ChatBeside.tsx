import { useRef, useState, type ReactNode } from "react";
import { useDragResize } from "@/hooks/useDragResize";
import { readDeviceNumber, writeDevice } from "@/lib/deviceStore";
import { cn } from "@/lib/utils";

const MIN_WIDTH = 280;
const MAX_WIDTH = 960;

/** Where each kind of pane keeps the width it was last dragged to. */
const WIDTHS = {
  side: { key: "qterm.chatSidePaneWidth", initial: 380 },
  session: { key: "qterm.botWorkerPaneWidth", initial: 460 },
} as const;

/**
 * What stands beside a conversation: a side chat, another session, a task's log.
 * Next to it while there is room for both, with 320px always left to the
 * conversation; in a narrow panel it lies over it from the right (ChatPanel puts
 * a scrim between, and shows one of these at a time).
 */
export function ChatBeside({
  width: kind,
  label,
  name,
  children,
}: {
  width: keyof typeof WIDTHS;
  label: string;
  /** Its data-chat, for what looks for it on the page. */
  name?: string;
  children: ReactNode;
}) {
  const { key, initial } = WIDTHS[kind];
  const [width, setWidth] = useState(() => readDeviceNumber(key, initial, MIN_WIDTH, MAX_WIDTH));
  const widthRef = useRef(width);
  widthRef.current = width;
  const { onPointerDown, resizing } = useDragResize({
    axis: "x",
    direction: -1,
    min: MIN_WIDTH,
    max: MAX_WIDTH,
    getValue: () => widthRef.current,
    onChange: setWidth,
    onEnd: (latest) => writeDevice(key, String(latest)),
  });

  return (
    <aside
      data-chat={name}
      aria-label={label}
      className={cn(
        "relative flex h-full shrink-0 flex-col border-l border-border/60 bg-panel",
        "@max-2xl/chat-panel:absolute @max-2xl/chat-panel:inset-y-0 @max-2xl/chat-panel:right-0 @max-2xl/chat-panel:z-40",
        "@max-2xl/chat-panel:w-[min(24rem,calc(100%-2.5rem))]! @max-2xl/chat-panel:max-w-none! @max-2xl/chat-panel:shadow-dialog"
      )}
      style={{ width, maxWidth: "min(70%, calc(100% - 320px))" }}
    >
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label={`Resize ${label.toLowerCase()}`}
        onPointerDown={onPointerDown}
        className={cn(
          "absolute left-0 top-0 z-10 h-full w-1 cursor-col-resize transition-colors hover:bg-primary/40 @max-2xl/chat-panel:hidden",
          resizing && "bg-primary/60"
        )}
      />
      {children}
    </aside>
  );
}
