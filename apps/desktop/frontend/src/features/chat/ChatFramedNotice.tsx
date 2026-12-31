import type { ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import { Reveal } from "@/components/ui/reveal";
import { PromptText } from "@/features/prompt";
import { cn } from "@/lib/utils";
import { ChatMarkdown } from "./ChatMarkdown";
import { useChatTimeline } from "./chatTimelineContext";
import { useKeptOpen } from "./useKeptOpen";

/**
 * Something in a chat that isn't part of the exchange (a schedule's prompt, a
 * report, another agent's message): one line saying what it is, with its text
 * folded away until asked for.
 */
export function ChatFramedNotice({
  id,
  icon,
  label,
  toggleLabel,
  body,
  markdown = true,
  defaultOpen = false,
  action,
}: {
  /** The message it is of. */
  id: string;
  icon: ReactNode;
  label: ReactNode;
  toggleLabel: string;
  body: string;
  /** An agent wrote it, so it reads as a reply does; a prompt shows as it was typed. */
  markdown?: boolean;
  defaultOpen?: boolean;
  /** Goes to what the note is about. */
  action?: { label: string; run: () => void };
}) {
  const [open, setOpen] = useKeptOpen(id, defaultOpen);
  const { onOpenFile } = useChatTimeline();
  return (
    <div className="flex flex-col pt-1">
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          className="focus-ring rounded-sm flex min-w-0 flex-1 items-center gap-2 text-left text-xs text-muted-foreground transition-colors hover:text-foreground"
        >
          {icon}
          <span className="min-w-0 truncate">{label}</span>
          <span className="h-px min-w-4 flex-1 bg-border/60" aria-hidden />
          <span className="flex shrink-0 items-center gap-0.5">
            {toggleLabel}
            <ChevronRight className={cn("size-3 transition-transform", open && "rotate-90")} />
          </span>
        </button>
        {action ? (
          <button
            type="button"
            onClick={action.run}
            className="focus-ring shrink-0 rounded px-1 text-xs text-muted-foreground transition-colors hover:bg-hover hover:text-foreground"
          >
            {action.label}
          </button>
        ) : null}
      </div>
      {/* The gap above sits inside the fold, so it goes with it. */}
      <Reveal open={open} className="pt-1.5">
        <div
          className={cn(
            "break-words rounded-lg border border-border/60 bg-muted/30 px-3 py-2 text-xs leading-relaxed text-foreground/85",
            !markdown && "whitespace-pre-wrap"
          )}
        >
          {markdown ? (
            <ChatMarkdown source={body} className="text-xs text-inherit" />
          ) : (
            <PromptText text={body} onOpenFile={onOpenFile} />
          )}
        </div>
      </Reveal>
    </div>
  );
}
