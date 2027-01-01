import type { ComponentType, ReactNode } from "react";
import { cn } from "@/lib/utils";
import { EmptyActionCard } from "./empty-action-card";
import { Button } from "./button";

export type EmptyIcon = ComponentType<{ className?: string }>;

export type EmptyAction = {
  id: string;
  label: string;
  description?: string;
  icon?: EmptyIcon;
  /** Formatted shortcut, on the action's card. */
  hotkey?: string;
  onClick: () => void;
  /** The one to suggest. */
  primary?: boolean;
};

/** page fills its space, compact is a card in a panel, inline one line in a list. */
type Look = "page" | "compact" | "inline";

const BOX: Record<Look, string> = {
  page: "flex h-full w-full flex-col items-center justify-center gap-5 px-8 py-10 text-center",
  compact:
    "flex w-full flex-col items-center gap-2.5 rounded-lg border border-dashed border-border/60 bg-card/40 px-4 py-5 text-center",
  inline: "flex w-full items-center gap-3 rounded-md border border-dashed border-border/60 bg-card/40 px-3 py-2",
};
const WORDS: Record<Look, { box: string; title: string; description: string }> = {
  page: {
    box: "max-w-md space-y-1.5",
    title: "text-base font-semibold text-foreground",
    description: "text-sm leading-relaxed text-muted-foreground",
  },
  compact: {
    box: "space-y-0.5",
    title: "text-sm font-medium text-foreground",
    description: "text-xs leading-relaxed text-muted-foreground",
  },
  inline: {
    box: "min-w-0 flex-1",
    title: "truncate text-xs font-medium text-foreground/85",
    description: "truncate text-xs text-muted-foreground",
  },
};

/** Anything empty: what this is, and the one thing to do about it. */
export function EmptyState({
  look = "page",
  icon: Icon,
  title,
  description,
  actions = [],
  className,
}: {
  look?: Look;
  icon?: EmptyIcon;
  title: string;
  description?: ReactNode;
  actions?: EmptyAction[];
  className?: string;
}) {
  const words = WORDS[look];
  const cards = look === "page" && actions.some((a) => a.description || a.hotkey);

  return (
    <div className={cn(BOX[look], className)}>
      {Icon && look === "inline" ? <Icon className="size-3.5 shrink-0 text-muted-foreground" /> : null}
      {Icon && look !== "inline" ? (
        <span
          className={cn(
            "flex items-center justify-center rounded-full border border-border/60 bg-card text-muted-foreground",
            look === "page" ? "size-12" : "size-8"
          )}
        >
          <Icon className={look === "page" ? "size-5" : "size-4"} />
        </span>
      ) : null}
      <div className={words.box}>
        <p className={words.title}>{title}</p>
        {description ? <div className={words.description}>{description}</div> : null}
      </div>
      {actions.length === 0 ? null : cards ? (
        <div className={cn("grid w-full max-w-md grid-cols-1 gap-2", actions.length > 1 && "sm:grid-cols-2")}>
          {actions.map((action) => (
            <EmptyActionCard key={action.id} action={action} />
          ))}
        </div>
      ) : (
        <div className="flex shrink-0 flex-wrap items-center justify-center gap-1.5">
          {actions.map(({ id, label, icon: ActionIcon, onClick, primary }) => (
            <Button
              key={id}
              type="button"
              size={look === "page" ? "default" : "sm"}
              variant={primary ? "default" : look === "inline" ? "ghost" : "outline"}
              onClick={onClick}
            >
              {ActionIcon ? <ActionIcon className="size-3.5" /> : null}
              {label}
            </Button>
          ))}
        </div>
      )}
    </div>
  );
}
