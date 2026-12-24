import { Plug, Sparkles, SquareSlash, X, type LucideIcon } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import type { InvocationKind } from "./invocations";

const LOOK: Record<InvocationKind, { Icon: LucideIcon; name: string; tone: string; icon: string }> = {
  skill: {
    Icon: Sparkles,
    name: "Skill",
    tone: "bg-primary/12 text-primary ring-primary/25",
    icon: "text-primary",
  },
  command: {
    Icon: SquareSlash,
    name: "Command",
    tone: "bg-primary/12 text-primary ring-primary/25",
    icon: "text-primary",
  },
  mcp: {
    Icon: Plug,
    name: "MCP",
    tone: "bg-status-success/12 text-status-success ring-status-success/25",
    icon: "text-status-success",
  },
};

type InvocationChipProps = {
  kind: InvocationKind;
  label: string;
  description?: string;
  /** Sits in running text or a tool row rather than in a row of chips. */
  inline?: boolean;
  onRemove?: () => void;
  className?: string;
};

/** A skill, command or MCP server a message calls. One with a description opens it. */
export function InvocationChip({ kind, label, description, inline, onRemove, className }: InvocationChipProps) {
  const { Icon, name, tone, icon } = LOOK[kind];
  const chip = cn(
    "inline-flex max-w-[220px] items-center gap-1 rounded-md font-medium ring-1 ring-inset",
    inline ? "px-1.5 py-px align-baseline text-[12px] leading-[1.35]" : "px-2 py-0.5 text-[11.5px] leading-snug",
    tone,
    onRemove && "pr-1",
    className
  );
  const body = (
    <>
      <Icon className="size-3 shrink-0" aria-hidden />
      <span className="truncate">{label}</span>
    </>
  );

  if (description && !onRemove) {
    return (
      <Popover>
        <PopoverTrigger
          type="button"
          title={`${name}: ${label}`}
          className={cn(
            chip,
            "cursor-pointer transition-opacity hover:opacity-85 focus-visible:outline-none focus-visible:ring-ring"
          )}
        >
          {body}
        </PopoverTrigger>
        <PopoverContent align="start" side="top" className="w-72 p-3">
          <div className="flex items-center gap-1.5">
            <Icon className={cn("size-3.5 shrink-0", icon)} />
            <span className="truncate text-xs font-semibold text-foreground">{label}</span>
            <span className="ml-auto shrink-0 rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
              {name}
            </span>
          </div>
          <p className="mt-1.5 max-h-48 overflow-y-auto text-[11.5px] leading-relaxed text-muted-foreground">
            {description}
          </p>
        </PopoverContent>
      </Popover>
    );
  }

  return (
    <span className={chip} title={description || `${name}: ${label}`}>
      {body}
      {onRemove ? (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onRemove();
          }}
          aria-label={`Remove ${label}`}
          className="ml-0.5 inline-flex size-3.5 shrink-0 items-center justify-center rounded-sm opacity-75 transition-opacity hover:bg-current/15 hover:opacity-100 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-current"
        >
          <X className="size-2.5" />
        </button>
      ) : null}
    </span>
  );
}
