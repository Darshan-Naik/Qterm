import { DropdownMenuLabel } from "@/components/ui/dropdown-menu";

/** Heads a picker whose choice the agent takes up on its next turn, not the one it is on. */
export function NextTurnLabel() {
  return (
    <DropdownMenuLabel className="text-[10.5px] font-normal text-muted-foreground">
      Applies to the next turn
    </DropdownMenuLabel>
  );
}
