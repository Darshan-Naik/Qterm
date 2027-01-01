import { memo, useCallback, useEffect, useRef, useState } from "react";
import { Reorder } from "motion/react";
import { PromptText, readablePrompt, type PromptNames } from "@/features/prompt";
import { cn } from "@/lib/utils";
import { openChatFile } from "../chatFileLinks";
import { parseTaskReport } from "../delegation/taskMessages";
import type { ChatQueuedMessage } from "../types";
import { ComposerQueueRow } from "./ComposerQueueRow";

/** A command only runs as a prompt of its own, so it stays one. */
const canGroup = (text: string): boolean => !text.trimStart().startsWith("/");

type ComposerQueueProps = {
  queued: ChatQueuedMessage[];
  /** They are shown, and nothing can be done with them for now. */
  disabled?: boolean;
  /** Where the files it names are. */
  cwd: string;
  /** Commands and MCP servers known to this chat, for chip details. */
  names?: PromptNames;
  onReorder?: (ids: string[]) => void;
  onGroup?: (id: string, grouped: boolean) => void;
  onSendNow: (id: string) => void;
  onEdit: (id: string) => void;
  onRemove: (id: string) => void;
};

/**
 * Messages waiting for the agent's turn to end, in the order they go: one box,
 * a line each, or grouped to go as one prompt. Dragged by the handle, or moved
 * with the arrow keys on it.
 */
export const ComposerQueue = memo(function ComposerQueue({
  queued,
  disabled = false,
  cwd,
  names,
  onReorder,
  onGroup,
  onSendNow,
  onEdit,
  onRemove,
}: ComposerQueueProps) {
  const onOpenFile = useCallback((path: string) => openChatFile(cwd, path), [cwd]);
  const renderText = useCallback(
    (text: string) =>
      parseTaskReport(text) ? readablePrompt(text) : <PromptText text={text} names={names} onOpenFile={onOpenFile} />,
    [names, onOpenFile]
  );

  // The order while one is dragged; main has it once it is dropped.
  const [order, setOrder] = useState(() => queued.map((m) => m.id));
  const orderRef = useRef(order);
  orderRef.current = order;
  useEffect(() => setOrder(queued.map((m) => m.id)), [queued]);

  if (queued.length === 0) return null;

  const byId = new Map(queued.map((m) => [m.id, m]));
  const shown = order.flatMap((id) => {
    const found = byId.get(id);
    return found ? [found] : [];
  });

  const move = (id: string, by: -1 | 1) => {
    const from = order.indexOf(id);
    const to = from + by;
    if (from < 0 || to < 0 || to >= order.length) return;
    const next = [...order];
    next.splice(from, 1);
    next.splice(to, 0, id);
    setOrder(next);
    onReorder?.(next);
  };

  return (
    <Reorder.Group
      as="ul"
      axis="y"
      values={order}
      onReorder={setOrder}
      aria-label="Queued messages"
      inert={disabled}
      className={cn(disabled && "opacity-60", "mb-2 max-h-52 divide-y divide-border/40 overflow-y-auto overflow-x-hidden rounded-xl border border-border/60 bg-composer")}
    >
      {shown.map((message, i) => (
        <ComposerQueueRow
          key={message.id}
          message={message}
          first={i === 0}
          movable={!!onReorder && shown.length > 1}
          groupable={!!onGroup && i > 0 && canGroup(message.text) && canGroup(shown[i - 1].text)}
          renderText={renderText}
          onMove={(by) => move(message.id, by)}
          onDropped={() => onReorder?.(orderRef.current)}
          onSendNow={onSendNow}
          onEdit={onEdit}
          onRemove={onRemove}
          onGroup={onGroup}
        />
      ))}
    </Reorder.Group>
  );
});
