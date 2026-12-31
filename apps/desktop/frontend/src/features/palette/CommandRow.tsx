import { Kbd } from "@/components/ui/kbd";
import { MatchText } from "@/components/ui/match-text";
import { cn } from "@/lib/utils";
import type { PaletteCommand } from "./paletteTypes";

/** One row in the command palette. */
export function CommandRow({
  id,
  command,
  labelIndexes,
  index,
  active,
  showGroup,
  onHover,
  onRun,
}: {
  id: string;
  command: PaletteCommand;
  labelIndexes?: readonly number[];
  index: number;
  active: boolean;
  showGroup: boolean;
  onHover: (index: number) => void;
  onRun: () => void;
}) {
  const Icon = command.icon;
  return (
    <button
      id={id}
      type="button"
      role="option"
      aria-selected={active}
      tabIndex={-1}
      data-palette-index={index}
      onMouseEnter={() => onHover(index)}
      onClick={onRun}
      className={cn(
        "flex min-h-8 w-full cursor-pointer items-center gap-2.5 rounded-md px-2.5 py-1.5 text-left text-sm transition-colors",
        active ? "bg-accent text-accent-foreground" : "text-foreground/90 hover:bg-hover",
      )}
    >
      <Icon className="size-3.5 shrink-0 text-muted-foreground" />
      <span className="min-w-0 flex-1 truncate">
        <MatchText text={command.label} indexes={labelIndexes} />
      </span>
      {command.detail ? (
        <span className="max-w-44 shrink-0 truncate text-meta text-muted-foreground">{command.detail}</span>
      ) : null}
      {showGroup ? <span className="shrink-0 text-meta text-muted-foreground">{command.group}</span> : null}
      {command.hotkey ? <Kbd className="h-4 shrink-0 px-1 text-micro">{command.hotkey}</Kbd> : null}
    </button>
  );
}
