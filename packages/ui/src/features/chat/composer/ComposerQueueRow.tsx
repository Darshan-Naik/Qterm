import { useState, type KeyboardEvent, type ReactNode } from "react";
import { Reorder, useDragControls } from "motion/react";
import { ArrowUp, Clock, GripVertical, Image as ImageIcon, Link2, Pencil, Unlink2, X } from "lucide-react";
import { IconButton } from "@/components/ui/icon-button";
import { follow } from "@/lib/motion";
import { cn } from "@/lib/utils";
import type { ChatQueuedMessage } from "../types";

export type ComposerQueueRowProps = {
  message: ChatQueuedMessage;
  first: boolean;
  movable: boolean;
  groupable: boolean;
  renderText: (text: string) => ReactNode;
  onMove: (by: -1 | 1) => void;
  onDropped: () => void;
  onSendNow: (id: string) => void;
  onEdit: (id: string) => void;
  onRemove: (id: string) => void;
  onGroup?: (id: string, grouped: boolean) => void;
};

/** One queued message row: drag by the handle or move with arrow keys, click to read in full. */
export function ComposerQueueRow({
  message,
  first,
  movable,
  groupable,
  renderText,
  onMove,
  onDropped,
  onSendNow,
  onEdit,
  onRemove,
  onGroup,
}: ComposerQueueRowProps) {
  const controls = useDragControls();
  // A long one is a line until it is clicked: then all of it, to read or copy.
  const [open, setOpen] = useState(false);
  const parts = message.parts?.length ? message.parts : null;
  const imageCount = message.imageCount ?? 0;

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
    event.preventDefault();
    onMove(event.key === "ArrowUp" ? -1 : 1);
  };

  return (
    <Reorder.Item
      as="li"
      value={message.id}
      dragListener={false}
      dragControls={controls}
      onDragEnd={onDropped}
      transition={follow}
      whileDrag={{ boxShadow: "var(--elevation-menu)" }}
      className="group/queued relative flex min-h-8 items-start gap-1.5 bg-composer py-1 pl-2 pr-1.5 text-sm"
    >
      {movable ? (
        <button
          type="button"
          onPointerDown={(event) => controls.start(event)}
          onKeyDown={onKeyDown}
          title="Drag to reorder"
          aria-label="Reorder queued message"
          className="relative flex h-6 w-5 shrink-0 cursor-grab touch-none items-center justify-center rounded text-muted-foreground focus-ring active:cursor-grabbing"
        >
          <Clock className="absolute size-3.5 text-status-waiting transition-opacity group-hover/queued:opacity-0 group-focus-within/queued:opacity-0" />
          <GripVertical className="absolute size-3.5 opacity-0 transition-opacity group-hover/queued:opacity-100 group-focus-within/queued:opacity-100" />
        </button>
      ) : (
        <span title="Queued" className="flex h-6 w-5 shrink-0 items-center justify-center text-muted-foreground">
          <Clock className="size-3.5 text-status-waiting" />
        </span>
      )}
      <div
        onClick={() => setOpen(true)}
        className={cn(
          "min-w-0 flex-1",
          open && "max-h-32 cursor-text select-text overflow-y-auto",
          // One prompt made of several: held together by a line down its side.
          parts && "my-0.5 border-l-2 border-primary/50 pl-2"
        )}
      >
        {(parts ?? [message.text]).map((text, i) => (
          <div key={i} className={cn("py-0.5 leading-5", open ? "whitespace-pre-wrap break-words" : "truncate")}>
            {renderText(text)}
          </div>
        ))}
      </div>
      {imageCount > 0 ? (
        <span
          title={`${imageCount} ${imageCount === 1 ? "image" : "images"}`}
          className="flex h-6 shrink-0 items-center gap-1 text-meta tabular-nums text-muted-foreground"
        >
          <ImageIcon className="size-3" />
          {imageCount}
        </span>
      ) : null}
      <div className="flex shrink-0 items-center">
        {parts && onGroup ? (
          <IconButton label="Ungroup" className="text-foreground/80" onClick={() => onGroup(message.id, false)}>
            <Unlink2 />
          </IconButton>
        ) : null}
        {groupable && onGroup ? (
          <IconButton
            label="Group with the one above"
            className="text-foreground/80"
            onClick={() => onGroup(message.id, true)}
          >
            <Link2 />
          </IconButton>
        ) : null}
        <IconButton
          label="Edit"
          className="text-primary hover:bg-primary/12 hover:text-primary"
          onClick={() => onEdit(message.id)}
        >
          <Pencil />
        </IconButton>
        <IconButton
          label="Remove"
          tone="danger"
          className="text-destructive"
          onClick={() => onRemove(message.id)}
        >
          <X />
        </IconButton>
        <IconButton
          label={first ? "Send now (↵)" : "Send now"}
          className="text-status-success hover:bg-status-success/12 hover:text-status-success"
          onClick={() => onSendNow(message.id)}
        >
          <ArrowUp />
        </IconButton>
      </div>
    </Reorder.Item>
  );
}
