import { Play, Square } from "lucide-react";
import { cn } from "@/lib/utils";
import type { ScriptGroup } from "./scripts";

/** After a group's name: how many it has, and running or stopping all of them. */
export function ScriptGroupActions({
  group,
  onRunAll,
  onStopAll,
}: {
  group: ScriptGroup;
  onRunAll: () => void;
  onStopAll: () => void;
}) {
  const stops = group.id === "running";
  const Icon = stops ? Square : Play;
  return (
    <>
      <span className="text-micro tabular-nums">{group.names.length}</span>
      <button
        type="button"
        onClick={stops ? onStopAll : onRunAll}
        className={cn(
          "ml-auto inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-muted-foreground transition-colors focus-ring",
          stops ? "hover:bg-destructive/12 hover:text-destructive" : "hover:bg-hover hover:text-foreground",
        )}
      >
        <Icon className="size-2.5" />
        {stops ? "Stop all" : "Run all"}
      </button>
    </>
  );
}
