import { Plug, Sparkles, SquareSlash, X, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import type { InvocationKind } from "./invocations";

export const INVOCATION_LOOK: Record<InvocationKind, { Icon: LucideIcon; name: string; tone: string; icon: string }> = {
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

export type InvocationChipProps = {
  kind: InvocationKind;
  label: string;
  description?: string;
  /** Sits in running text or a tool row rather than in a row of chips. */
  inline?: boolean;
  onRemove?: () => void;
  className?: string;
};

type ChipShape = Pick<InvocationChipProps, "kind" | "inline" | "className">;

export function invocationChipClass({ kind, inline, className }: ChipShape): string {
  return cn(
    "inline-flex max-w-[220px] items-center gap-1 rounded-md font-medium ring-1 ring-inset",
    inline ? "px-1.5 py-px align-baseline text-[12px] leading-[1.35]" : "px-2 py-0.5 text-[11.5px] leading-snug",
    INVOCATION_LOOK[kind].tone,
    className
  );
}

/** The chip as drawn, with a way to take it out. */
export function InvocationChipFace({ kind, label, description, inline, onRemove, className }: InvocationChipProps) {
  const { Icon, name } = INVOCATION_LOOK[kind];
  return (
    <span
      className={invocationChipClass({ kind, inline, className: cn(onRemove && "pr-1", className) })}
      title={description || `${name}: ${label}`}
    >
      <Icon className="size-3 shrink-0" aria-hidden />
      <span className="truncate">{label}</span>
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
