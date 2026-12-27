import { memo, useCallback } from "react";
import { Pencil, X } from "lucide-react";
import { WithTooltip } from "@/components/ui/tooltip";
import { PromptText, readablePrompt } from "@/features/prompt";
import { openChatFile } from "../chatFileLinks";
import { parseTaskReport } from "../delegation/taskMessages";
import type { ChatQueuedMessage } from "../types";

type ComposerQueueProps = {
  queued: ChatQueuedMessage[];
  /** Where the files it names are. */
  cwd: string;
  onSendNow: (id: string) => void;
  onEdit: (id: string) => void;
  onRemove: (id: string) => void;
};

const ICON_BUTTON =
  "flex size-5 shrink-0 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground";

/**
 * Sent while the agent was busy: these wait for its turn to end, in order.
 * "Send now" hands one to the agent mid-turn instead, as does Enter in an
 * empty box, oldest first.
 */
export const ComposerQueue = memo(function ComposerQueue({
  queued,
  cwd,
  onSendNow,
  onEdit,
  onRemove,
}: ComposerQueueProps) {
  const onOpenFile = useCallback((path: string) => openChatFile(cwd, path), [cwd]);
  if (queued.length === 0) return null;
  return (
    <ul className="mb-2 flex flex-col gap-1">
      {queued.map((message, index) => (
        <li
          key={message.id}
          className="flex items-start gap-2 rounded-xl border border-dashed border-border/70 px-3 py-1.5 text-[13px]"
        >
          <span className="shrink-0 pt-px text-[11px] text-muted-foreground">Queued</span>
          {/* Selectable and shown in full past one line, so it can be read back. */}
          <span className="max-h-24 min-w-0 flex-1 cursor-text select-text overflow-y-auto whitespace-pre-wrap break-words">
            {parseTaskReport(message.text) ? (
              readablePrompt(message.text)
            ) : (
              <PromptText text={message.text} onOpenFile={onOpenFile} />
            )}
          </span>
          {message.imageCount ? (
            <span className="shrink-0 pt-px text-[11px] text-muted-foreground">
              {message.imageCount} {message.imageCount === 1 ? "attachment" : "attachments"}
            </span>
          ) : null}
          <WithTooltip label={index === 0 ? "Send now (Enter)" : "Send now"} side="top">
            <button
              type="button"
              onClick={() => onSendNow(message.id)}
              className="shrink-0 rounded px-1.5 py-0.5 text-[12px] font-medium transition-colors hover:bg-accent"
            >
              Send now
            </button>
          </WithTooltip>
          <WithTooltip label="Edit" side="top">
            <button
              type="button"
              aria-label="Edit queued message"
              onClick={() => onEdit(message.id)}
              className={ICON_BUTTON}
            >
              <Pencil className="size-3" />
            </button>
          </WithTooltip>
          <WithTooltip label="Remove" side="top">
            <button
              type="button"
              aria-label="Remove queued message"
              onClick={() => onRemove(message.id)}
              className={ICON_BUTTON}
            >
              <X className="size-3" />
            </button>
          </WithTooltip>
        </li>
      ))}
    </ul>
  );
});
