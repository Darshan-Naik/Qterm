import { useRef } from "react";
import { Pencil, RotateCcw } from "lucide-react";
import { chordFromEvent, chordId, formatChord } from "@/lib/shortcuts";
import { cn } from "@/lib/utils";
import { saveSystemHotkey, type SystemHotkey } from "../systemHotkeys";
import { ShortcutKeys } from "../ui/ShortcutKeys";
import { useChordRecorder } from "./useChordRecorder";

/** One shortcut that works from any app: what it is on now, a new one, off, or the default again. */
export function SystemHotkeyRow({
  hotkey,
  label,
  description,
}: {
  hotkey: SystemHotkey;
  label: string;
  description: string;
}) {
  const rowRef = useRef<HTMLDivElement>(null);
  const chord = hotkey.chord ?? null;
  const customized = !chord || chordId(chord) !== chordId(hotkey.default);
  const { recording, start } = useChordRecorder(rowRef, (e) => {
    if (e.key === "Backspace" || e.key === "Delete") {
      void saveSystemHotkey(hotkey.id, null);
      return true;
    }
    const next = chordFromEvent(e, { anywhere: true });
    if (next) void saveSystemHotkey(hotkey.id, next);
    return next !== null;
  });

  return (
    <div
      ref={rowRef}
      className={cn("group flex items-center gap-3 px-4 py-2.5 transition-colors", recording && "bg-secondary/40")}
    >
      <div className="min-w-0 flex-1">
        <div className="text-[13px] font-medium leading-snug">{label}</div>
        <div
          className={cn(
            "mt-0.5 text-[12px] leading-snug text-muted-foreground",
            hotkey.taken && !recording && "text-[color:var(--color-status-waiting)]"
          )}
        >
          {recording
            ? "Backspace turns it off. Esc cancels."
            : hotkey.taken
              ? "Another app uses this shortcut. Pick a different one."
              : description}
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-1">
        {customized && !recording ? (
          <button
            type="button"
            title="Reset to default"
            aria-label={`Reset ${label} to default`}
            className="flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground opacity-0 transition-opacity hover:bg-secondary hover:text-foreground focus-visible:opacity-100 group-hover:opacity-100"
            onClick={() => void saveSystemHotkey(hotkey.id, hotkey.default)}
          >
            <RotateCcw className="h-3 w-3" />
          </button>
        ) : null}
        <button
          type="button"
          title={chord ? `Edit shortcut (${formatChord(chord)})` : "Set shortcut"}
          onClick={start}
          className={cn(
            "inline-flex h-8 items-center gap-1.5 rounded-lg px-1.5 transition-colors",
            recording ? "bg-secondary text-foreground ring-1 ring-foreground/20" : "hover:bg-foreground/5"
          )}
        >
          {recording ? (
            <span className="animate-pulse px-1.5 text-[12px] text-muted-foreground">Press keys…</span>
          ) : chord ? (
            <>
              <ShortcutKeys chords={[chord]} />
              <Pencil
                className="h-3 w-3 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-70"
                aria-hidden
              />
            </>
          ) : (
            <span className="px-1.5 text-[12px] text-muted-foreground">Off</span>
          )}
        </button>
      </div>
    </div>
  );
}
