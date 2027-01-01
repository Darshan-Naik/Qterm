import { RotateCcw } from "lucide-react";
import type { KeyChord } from "@/lib/shortcuts";
import { cn } from "@/lib/utils";
import { ShortcutKeys } from "./ShortcutKeys";

/**
 * A shortcut's keys as the button that changes them. The same button from start
 * to finish, so focus stays on it while the new keys are pressed.
 */
export function ChordButton({
  label,
  chords,
  recording,
  onToggle,
  onReset,
}: {
  /** What the shortcut does. */
  label: string;
  /** None: it is off. */
  chords: KeyChord[];
  recording: boolean;
  onToggle: () => void;
  /** There while it isn't on its default keys. */
  onReset?: () => void;
}) {
  return (
    <>
      {onReset && !recording ? (
        <button
          type="button"
          title="Reset to default"
          aria-label={`Reset ${label} to default`}
          className="flex size-6 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-hover hover:text-foreground focus-ring"
          onClick={onReset}
        >
          <RotateCcw className="size-3" />
        </button>
      ) : null}
      <button
        type="button"
        aria-label={recording ? `Press the new keys for ${label}` : `Change the keys for ${label}`}
        title={recording ? undefined : "Click to change"}
        onClick={onToggle}
        className={cn(
          "inline-flex h-7.5 min-w-7.5 cursor-pointer items-center justify-center rounded-md px-1 transition-colors focus-ring",
          recording ? "min-w-28 border border-primary/60 bg-primary/10 text-xs text-primary" : "hover:bg-hover",
        )}
      >
        {recording ? (
          "Press keys…"
        ) : chords.length > 0 ? (
          <ShortcutKeys chords={chords} />
        ) : (
          <span className="px-1.5 text-xs text-muted-foreground">Off</span>
        )}
      </button>
    </>
  );
}
