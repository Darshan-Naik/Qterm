import { useRef, useState } from "react";
import { Pencil, RotateCcw } from "lucide-react";
import {
  chordFromEvent,
  effectiveChords,
  formatChords,
  isCustomized,
  type ShortcutId,
} from "@/lib/shortcuts";
import { describeChordConflict } from "@/lib/snippets";
import { resetKeybinding, setKeybinding, uiStore, useUI } from "@/store/ui";
import { cn } from "@/lib/utils";
import { ShortcutKeys } from "../ui/ShortcutKeys";
import { useChordRecorder } from "./useChordRecorder";

export function ShortcutRow({
  id,
  label,
  description,
}: {
  id: ShortcutId;
  label: string;
  description?: string;
}) {
  const customChords = useUI((s) => s.keybindings[id]);
  const singleMap = customChords ? { [id]: customChords } : {};
  const customized = isCustomized(id, singleMap);
  const chords = effectiveChords(id, singleMap);
  const [conflict, setConflict] = useState<string | null>(null);
  const rowRef = useRef<HTMLDivElement>(null);
  const { recording, start } = useChordRecorder(rowRef, (e) => {
    const next = chordFromEvent(e);
    if (!next) return false;
    const other = describeChordConflict(next, {
      keybindings: uiStore.get().keybindings,
      snippets: uiStore.get().snippets,
      exceptShortcutId: id,
    });
    if (other) {
      setConflict(`Used by ${other}`);
      return false;
    }
    void setKeybinding(id, [next]);
    return true;
  });
  const problem = recording ? conflict : null;

  return (
    <div
      ref={rowRef}
      className={cn(
        "group flex items-center gap-3 px-4 py-2.5 transition-colors",
        recording && "bg-secondary/40"
      )}
    >
      <div className="min-w-0 flex-1">
        <div className="text-[13px] font-medium leading-snug">{label}</div>
        {(description || problem) && (
          <div
            className={cn(
              "mt-0.5 text-[12px] leading-snug",
              problem ? "text-destructive" : "text-muted-foreground"
            )}
          >
            {problem || description}
          </div>
        )}
      </div>

      <div className="flex shrink-0 items-center gap-1">
        {customized && !recording && (
          <button
            type="button"
            title="Reset to default"
            className="flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground opacity-0 transition-opacity hover:bg-secondary hover:text-foreground group-hover:opacity-100 focus-visible:opacity-100"
            onClick={() => void resetKeybinding(id)}
          >
            <RotateCcw className="h-3 w-3" />
          </button>
        )}

        <button
          type="button"
          title={recording ? "Press new keys · Esc to cancel" : `Edit shortcut (${formatChords(chords)})`}
          onClick={() => {
            if (recording) return;
            setConflict(null);
            start();
          }}
          className={cn(
            "inline-flex h-8 items-center gap-1.5 rounded-lg px-1.5 transition-colors",
            recording
              ? "bg-secondary text-foreground ring-1 ring-foreground/20"
              : "hover:bg-foreground/5"
          )}
        >
          {recording ? (
            <span className="animate-pulse px-1.5 text-[12px] text-muted-foreground">Press keys…</span>
          ) : (
            <>
              <ShortcutKeys chords={chords} />
              <Pencil
                className="h-3 w-3 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-70"
                aria-hidden
              />
            </>
          )}
        </button>
      </div>
    </div>
  );
}
