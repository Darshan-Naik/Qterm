import { ChevronsUpDown } from "lucide-react";

/** A run of unchanged lines folded away; opens in place. */
export function ReviewFoldBar({ count, onOpen }: { count: number; onOpen: () => void }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className="flex w-full cursor-pointer items-center gap-1.5 bg-muted/40 px-3 py-1 text-left font-sans text-[11px] text-muted-foreground hover:bg-accent hover:text-foreground"
    >
      <ChevronsUpDown className="size-3" />
      {count} unmodified line{count === 1 ? "" : "s"}
    </button>
  );
}
