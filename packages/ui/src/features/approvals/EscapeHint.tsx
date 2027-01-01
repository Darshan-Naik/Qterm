import { Kbd } from "@/components/ui/kbd";

/** On a card's last row while the card has the focus: the way back by key. */
export function EscapeHint() {
  return (
    <span className="mr-auto hidden pointer-coarse:!hidden min-w-0 items-center gap-1 text-meta text-muted-foreground group-focus-within/approval:flex">
      <Kbd>Esc</Kbd>
      <span className="truncate">Back to the box</span>
    </span>
  );
}
