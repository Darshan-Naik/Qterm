import { X } from "lucide-react";
import { useShortcutLabel } from "@/hooks/useShortcutLabel";
import { useShownUnsaved } from "@/hooks/useUnsaved";
import { cn } from "@/lib/utils";

/** A tab's cross. Over unsaved text a dot stands in for it until the pointer is there. */
export function TabCloseButton({
  label = "Close tab",
  dirty = false,
  onClose,
}: {
  label?: string;
  dirty?: boolean;
  onClose: () => void;
}) {
  const shortcut = useShortcutLabel("closePane");
  const unsaved = useShownUnsaved(dirty);
  return (
    <button
      type="button"
      tabIndex={-1}
      aria-label={label}
      title={`${unsaved ? "Unsaved · " : ""}${label}${shortcut ? ` (${shortcut})` : ""}`}
      onClick={(e) => {
        e.stopPropagation();
        onClose();
      }}
      // Pressing it must not pick or drag the tab.
      onMouseDown={(e) => e.stopPropagation()}
      className="group/close relative shrink-0 rounded p-0.5 text-muted-foreground transition-colors focus-ring hover:bg-hover hover:text-foreground"
    >
      {unsaved ? (
        <span
          role="img"
          aria-label="Unsaved changes"
          className="absolute inset-0 m-auto size-2 rounded-full bg-foreground/80 transition-opacity group-hover/close:opacity-0 group-focus-visible/close:opacity-0"
        />
      ) : null}
      <X
        className={cn(
          "size-3",
          unsaved && "opacity-0 transition-opacity group-hover/close:opacity-100 group-focus-visible/close:opacity-100"
        )}
      />
    </button>
  );
}
