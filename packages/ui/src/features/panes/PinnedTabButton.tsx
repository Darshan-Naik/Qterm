import { Pin } from "lucide-react";
import { useShownUnsaved } from "@/hooks/useUnsaved";

/** In a pinned tab's cross's place: says it is pinned, and unpins it. A dot beside it is unsaved text. */
export function PinnedTabButton({ dirty = false, onUnpin }: { dirty?: boolean; onUnpin: () => void }) {
  const unsaved = useShownUnsaved(dirty);
  return (
    <>
      {unsaved ? (
        <span
          role="img"
          aria-label="Unsaved changes"
          title="Unsaved changes"
          className="size-2 shrink-0 rounded-full bg-foreground/80"
        />
      ) : null}
      <button
        type="button"
        tabIndex={-1}
        aria-label="Unpin tab"
        title="Unpin tab"
        onClick={(e) => {
          e.stopPropagation();
          onUnpin();
        }}
        onMouseDown={(e) => e.stopPropagation()}
        className="shrink-0 rounded p-0.5 text-muted-foreground transition-colors focus-ring hover:bg-hover hover:text-foreground"
      >
        <Pin className="size-3" />
      </button>
    </>
  );
}
