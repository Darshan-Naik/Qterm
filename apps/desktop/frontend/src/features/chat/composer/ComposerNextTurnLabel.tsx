import { DropdownMenuLabel } from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

type ComposerNextTurnLabelProps = {
  className?: string;
};

/** Heads a picker whose change waits for the turn under way to end. */
export function ComposerNextTurnLabel({ className }: ComposerNextTurnLabelProps) {
  return (
    <DropdownMenuLabel className={cn("px-2 py-1 text-[10.5px] font-normal text-muted-foreground", className)}>
      Applies to next turn
    </DropdownMenuLabel>
  );
}
