import { Check, ChevronDown, Laptop, Server } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { MachineMark, openAddMachine } from "@/features/machines";
import { useMachines } from "@/lib/machines";
import { cn } from "@/lib/utils";
import { NEW_CHAT_CHIP_CLASS } from "./chipClass";

/** Which computer it runs on. Not drawn while there is only this one. */
export function NewChatMachinePicker({
  machineId,
  onPick,
  className,
}: {
  /** "" is this Mac. */
  machineId: string;
  onPick: (machineId: string) => void;
  className?: string;
}) {
  const machines = useMachines();
  if (machines.length === 0) return null;
  const machine = machines.find((m) => m.id === machineId);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger aria-label="Machine" className={cn(NEW_CHAT_CHIP_CLASS, className)}>
        {machine ? <Server className="size-3.5 shrink-0" /> : <Laptop className="size-3.5 shrink-0" />}
        <span className="truncate">{machine?.name ?? "This Mac"}</span>
        <ChevronDown className="size-3 shrink-0" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" side="top" className="max-h-96 w-60 overflow-y-auto">
        <DropdownMenuItem onSelect={() => onPick("")} className="gap-2">
          <Laptop className="size-3.5 shrink-0 opacity-70" />
          <span className="min-w-0 flex-1 truncate">This Mac</span>
          {!machine ? <Check className="size-3.5 shrink-0 text-primary" /> : null}
        </DropdownMenuItem>
        {machines.map((m) => (
          <DropdownMenuItem key={m.id} disabled={m.status !== "connected"} onSelect={() => onPick(m.id)} className="gap-2">
            <Server className="size-3.5 shrink-0 opacity-70" />
            <span className="min-w-0 flex-1 truncate">{m.name}</span>
            {m.id === machineId ? <Check className="size-3.5 shrink-0 text-primary" /> : <MachineMark machineId={m.id} />}
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={openAddMachine} className="gap-2">
          <Server className="size-3.5 shrink-0 opacity-70" />
          Add machine
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
