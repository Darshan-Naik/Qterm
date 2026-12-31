import { ChevronsUpDown } from "lucide-react";

/** A run of unchanged lines folded away; opens in place. */
export function ReviewFoldBar({ count, onOpen }: { count: number; onOpen: () => void }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className="flex w-full bg-muted/40 py-1 text-left font-sans text-meta text-muted-foreground transition-colors hover:bg-hover hover:text-foreground focus-ring-inset"
    >
      <span className="sticky left-0 flex items-center gap-1.5 px-3">
        <ChevronsUpDown className="size-3" />
        {count} unmodified line{count === 1 ? "" : "s"}
      </span>
    </button>
  );
}
