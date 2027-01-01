import { Download, Eraser, Play, SquareTerminal } from "lucide-react";
import { MatchText } from "@/components/ui/match-text";
import { cn } from "@/lib/utils";
import { ScriptActions, type ScriptActionsProps } from "./ScriptActions";
import type { ScriptItem } from "./scriptItems";

const ICONS = { project: Play, saved: SquareTerminal, install: Download, clean: Eraser } as const;

/** One script in the palette. */
export function ScriptPaletteRow({
  id,
  index,
  item,
  indexes,
  active,
  running,
  showSection,
  onHover,
  onRun,
  ...actions
}: Omit<ScriptActionsProps, "revealClass" | "label"> & {
  id: string;
  index: number;
  item: ScriptItem;
  /** Where the search matched, in its label and its command. */
  indexes: readonly (readonly number[])[];
  active: boolean;
  running: boolean;
  showSection: boolean;
  onHover: (index: number) => void;
  onRun: () => void;
}) {
  const Icon = ICONS[item.kind];
  const danger = item.kind === "clean";
  return (
    <div
      id={id}
      role="option"
      aria-selected={active}
      data-palette-index={index}
      onMouseMove={() => !active && onHover(index)}
      onClick={onRun}
      className={cn(
        "flex cursor-pointer items-center gap-2.5 rounded-md px-2.5 py-1.5 text-sm",
        active && "bg-accent text-accent-foreground",
        danger && "text-destructive"
      )}
    >
      <span className="flex size-3.5 shrink-0 items-center justify-center">
        {running ? (
          <span aria-label="Running" className="size-1.5 rounded-full bg-status-running" />
        ) : (
          <Icon className={cn("size-3.5", !danger && "text-muted-foreground")} />
        )}
      </span>
      <span className="flex min-w-0 flex-1 flex-col leading-tight">
        <span className="truncate font-medium">
          <MatchText text={item.label} indexes={indexes[0]} />
        </span>
        <span className="truncate font-mono text-micro text-muted-foreground">
          <MatchText text={item.detail} indexes={indexes[1]} />
        </span>
      </span>
      {showSection ? <span className="shrink-0 text-meta text-muted-foreground">{item.section}</span> : null}
      <ScriptActions label={item.label} revealClass={active ? "" : "hidden"} {...actions} />
    </div>
  );
}
