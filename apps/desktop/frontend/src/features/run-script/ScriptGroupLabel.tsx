import type { ReactNode } from "react";
import { Play, Square } from "lucide-react";
import { DropdownMenuLabel } from "@/components/ui/dropdown-menu";
import type { ScriptGroup } from "./scripts";

/** A group's heading in the Run script menu, with its bulk action. */
export function ScriptGroupLabel({
  group,
  onRunAll,
  onStopAll,
}: {
  group: ScriptGroup;
  onRunAll: () => void;
  onStopAll: () => void;
}) {
  const many = group.names.length > 1;
  return (
    <DropdownMenuLabel className="flex items-center gap-1.5 pt-1.5 text-[10.5px]">
      {group.label}
      <span className="tabular-nums text-muted-foreground/70">{group.names.length}</span>
      {many && group.id === "running" ? (
        <BulkButton icon={<Square className="size-2.5" />} label="Stop all" onClick={onStopAll} />
      ) : null}
      {many && group.id === "pinned" ? (
        <BulkButton icon={<Play className="size-2.5" />} label="Run all" onClick={onRunAll} />
      ) : null}
    </DropdownMenuLabel>
  );
}

function BulkButton({ icon, label, onClick }: { icon: ReactNode; label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="ml-auto inline-flex cursor-pointer items-center gap-1 rounded px-1 py-0.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
    >
      {icon}
      {label}
    </button>
  );
}
