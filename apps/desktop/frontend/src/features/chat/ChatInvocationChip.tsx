import { memo } from "react";
import { Plug, Sparkles, X } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import type { ChatInvocationKind } from "./invocations";

const CHIP_TONE: Record<ChatInvocationKind, string> = {
  skill: "bg-primary/12 text-primary ring-primary/25 hover:bg-primary/18",
  mcp: "bg-status-success/12 text-status-success ring-status-success/25 hover:bg-status-success/18",
};

export const INVOCATION_ICON = { skill: Sparkles, mcp: Plug } as const;
export const INVOCATION_LABEL = { skill: "Skill", mcp: "MCP" } as const;

type ChatInvocationChipProps = {
  kind: ChatInvocationKind;
  label: string;
  description?: string;
  /** Shown under the description, in a code face (what was typed). */
  meta?: string;
  /** Sized to sit in a line of text or a tool row. */
  inline?: boolean;
  /** Given: the chip has a remove button (the composer's). */
  onRemove?: () => void;
  className?: string;
};

/** A skill or MCP server named in a message or used by a tool call. */
export const ChatInvocationChip = memo(function ChatInvocationChip({
  kind,
  label,
  description,
  meta,
  inline = false,
  onRemove,
  className,
}: ChatInvocationChipProps) {
  const Icon = INVOCATION_ICON[kind];
  const kindLabel = INVOCATION_LABEL[kind];
  const title = `${kindLabel}: ${label}`;
  const chipClass = cn(
    "inline-flex max-w-[220px] items-center gap-1 rounded-md font-medium ring-1 ring-inset transition-colors",
    inline ? "mx-0.5 px-1.5 py-px align-baseline text-[12px] leading-[1.35]" : "px-2 py-0.5 text-[11.5px] leading-snug",
    CHIP_TONE[kind],
    className
  );
  const body = (
    <>
      <Icon className="size-3 shrink-0" aria-hidden />
      <span className="truncate">{label}</span>
    </>
  );

  if (onRemove) {
    return (
      <span className={cn(chipClass, "pr-1")} title={title}>
        {body}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onRemove();
          }}
          aria-label={`Remove ${kindLabel.toLowerCase()} ${label}`}
          className="ml-0.5 inline-flex size-3.5 shrink-0 items-center justify-center rounded-sm opacity-75 transition-opacity hover:opacity-100 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-current"
        >
          <X className="size-2.5" />
        </button>
      </span>
    );
  }

  if (description || meta) {
    return (
      <Popover>
        <PopoverTrigger
          type="button"
          title={title}
          className={cn(chipClass, "cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring")}
        >
          {body}
        </PopoverTrigger>
        <PopoverContent align="start" side="top" sideOffset={6} className="w-72 p-3">
          <div className="flex items-center gap-1.5">
            <Icon className={cn("size-3.5 shrink-0", kind === "skill" ? "text-primary" : "text-status-success")} />
            <span className="truncate text-xs font-semibold text-foreground">{label}</span>
            <span className="ml-auto shrink-0 rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
              {kindLabel}
            </span>
          </div>
          {description ? (
            <p className="mt-1.5 text-[11.5px] leading-relaxed text-muted-foreground">{description}</p>
          ) : null}
          {meta ? <p className="mt-1.5 font-mono text-[10.5px] text-muted-foreground/80">{meta}</p> : null}
        </PopoverContent>
      </Popover>
    );
  }

  return (
    <span className={chipClass} title={title}>
      {body}
    </span>
  );
});
