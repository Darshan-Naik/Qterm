import { Eye, Pencil, Pin, PinOff, Square, Trash2 } from "lucide-react";
import { IconButton } from "@/components/ui/icon-button";

export type ScriptActionsProps = {
  label: string;
  pinned?: boolean;
  /** The row is under the pointer or picked: what is there all the time shows without it. */
  revealClass: string;
  onTogglePin?: () => void;
  /** Only the user's own scripts have these two. */
  onEdit?: () => void;
  onDelete?: () => void;
  /** Set while it runs. */
  onStop?: () => void;
  /** Set while the terminal it last ran in is there. */
  onView?: () => void;
};

/** What can be done to a script beside running it, at the end of its row. */
export function ScriptActions({
  label,
  pinned,
  revealClass,
  onTogglePin,
  onEdit,
  onDelete,
  onStop,
  onView,
}: ScriptActionsProps) {
  // The row itself runs the script; Radix DropdownMenuItem triggers onSelect on pointerUp.
  const only = (act: () => void) => ({
    tabIndex: -1,
    onPointerDown: (event: React.PointerEvent) => event.stopPropagation(),
    onPointerUp: (event: React.PointerEvent) => event.stopPropagation(),
    onClick: (event: React.MouseEvent) => {
      event.preventDefault();
      event.stopPropagation();
      act();
    },
  });
  return (
    <span className="-my-0.5 -mr-1 flex shrink-0 items-center">
      {onEdit ? (
        <IconButton label="Edit script" aria-label={`Edit ${label}`} className={revealClass} {...only(onEdit)}>
          <Pencil />
        </IconButton>
      ) : null}
      {onDelete ? (
        <IconButton
          label="Delete script"
          aria-label={`Delete ${label}`}
          tone="danger"
          className={revealClass}
          {...only(onDelete)}
        >
          <Trash2 />
        </IconButton>
      ) : null}
      {onView ? (
        <IconButton label="View terminal" aria-label={`View ${label}`} className={revealClass} {...only(onView)}>
          <Eye />
        </IconButton>
      ) : null}
      {onTogglePin ? (
        <IconButton
          label={pinned ? "Unpin" : "Pin to top"}
          aria-label={pinned ? `Unpin ${label}` : `Pin ${label}`}
          className={pinned ? undefined : revealClass}
          {...only(onTogglePin)}
        >
          {pinned ? <PinOff /> : <Pin />}
        </IconButton>
      ) : null}
      {onStop ? (
        <IconButton label="Stop" aria-label={`Stop ${label}`} tone="danger" {...only(onStop)}>
          <Square />
        </IconButton>
      ) : null}
    </span>
  );
}
