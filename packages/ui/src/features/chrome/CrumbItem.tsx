import type { ReactNode } from "react";
import { Command } from "cmdk";
import { Check } from "lucide-react";
import { MatchText } from "@/components/ui/match-text";

/** One thing to switch to in a breadcrumb menu. */
export function CrumbItem({
  id,
  name,
  indexes,
  icon,
  detail,
  current,
  onPick,
}: {
  id: string;
  name: string;
  /** Where the search matched the name. */
  indexes?: readonly number[];
  icon: ReactNode;
  detail?: ReactNode;
  current: boolean;
  onPick: () => void;
}) {
  return (
    <Command.Item
      value={id}
      onSelect={onPick}
      className="flex min-h-7 cursor-default items-center gap-2 rounded-md px-2 py-1 text-xs text-foreground/90 aria-selected:bg-accent aria-selected:text-accent-foreground"
    >
      {icon}
      <span className="min-w-0 flex-1 truncate">
        <MatchText text={name} indexes={indexes} />
      </span>
      {detail ? <span className="shrink-0 tabular-nums text-muted-foreground">{detail}</span> : null}
      {current ? <Check className="size-3.5 shrink-0 text-primary" aria-label="Current" /> : null}
    </Command.Item>
  );
}
