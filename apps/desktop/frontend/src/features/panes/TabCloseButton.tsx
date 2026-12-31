import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { editorAutoSave } from "@/features/files/autoSavePref";
import { useShortcutLabel } from "@/hooks/useShortcutLabel";
import { cn } from "@/lib/utils";

/** With auto save on, text is unsaved for a moment at every pause: the dot is for what stays so. */
const AUTO_SAVE_MS = 2000;

function useLasting(on: boolean, ms: number): boolean {
  const [lasted, setLasted] = useState(false);
  useEffect(() => {
    if (!on || ms === 0) return;
    const timer = window.setTimeout(() => setLasted(true), ms);
    return () => {
      window.clearTimeout(timer);
      setLasted(false);
    };
  }, [on, ms]);
  return on && (ms === 0 || lasted);
}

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
  const autoSave = editorAutoSave.useValue();
  const unsaved = useLasting(dirty, autoSave ? AUTO_SAVE_MS : 0);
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
