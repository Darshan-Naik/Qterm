import type { ReactNode } from "react";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { ScriptActions, type ScriptActionsProps } from "./ScriptActions";

/** One script in the Run script menu: run on click, everything else beside it. */
export function ScriptRow({
  label,
  detail,
  icon,
  running,
  tone,
  onRun,
  ...actions
}: Omit<ScriptActionsProps, "revealClass"> & {
  detail?: string;
  icon: ReactNode;
  running?: boolean;
  tone?: "default" | "danger";
  onRun: () => void;
}) {
  return (
    <DropdownMenuItem className="group" tone={tone} title={running ? "View terminal" : undefined} onSelect={onRun}>
      <span className="flex size-3.5 shrink-0 items-center justify-center [&_svg]:size-3.5">
        {running ? <span aria-label="Running" className="size-1.5 rounded-full bg-status-running" /> : icon}
      </span>
      <span className="flex min-w-0 flex-1 flex-col leading-tight">
        <span className="truncate" data-truncate-title={label}>
          {label}
        </span>
        {detail ? <span className="truncate font-mono text-micro text-muted-foreground">{detail}</span> : null}
      </span>
      <ScriptActions label={label} revealClass="hidden group-data-[highlighted]:inline-flex" {...actions} />
    </DropdownMenuItem>
  );
}
