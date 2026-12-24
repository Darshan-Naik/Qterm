import { useRef, useState } from "react";
import { Pencil, X } from "lucide-react";
import { chordFromEvent, formatChords, type KeyChord } from "@/lib/shortcuts";
import { describeChordConflict } from "@/lib/snippets";
import { uiStore } from "@/store/ui";
import { cn } from "@/lib/utils";
import { ShortcutKeys } from "../ui/ShortcutKeys";
import { useChordRecorder } from "./useChordRecorder";

export function SnippetShortcutButton({
  snippetId,
  chord,
  onChange,
}: {
  snippetId: string;
  chord?: KeyChord;
  onChange: (chord: KeyChord | undefined) => void;
}) {
  const [conflict, setConflict] = useState<string | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const { recording, start } = useChordRecorder(wrapRef, (e) => {
    const bare = !e.metaKey && !e.ctrlKey && !e.altKey;
    if (bare && e.key === "Backspace") {
      onChange(undefined);
      return true;
    }
    const next = chordFromEvent(e);
    if (!next) {
      if (!["Meta", "Control", "Alt", "Shift"].includes(e.key)) setConflict("Shortcuts need ⌘ or Ctrl, like ⌘G.");
      return false;
    }
    const other = describeChordConflict(next, {
      keybindings: uiStore.get().keybindings,
      snippets: uiStore.get().snippets,
      exceptSnippetId: snippetId,
    });
    if (other) {
      setConflict(`Used by ${other}`);
      return false;
    }
    onChange(next);
    return true;
  });

  const chords = chord ? [chord] : [];

  return (
    <div ref={wrapRef} className="flex flex-col items-start gap-1">
      <div className="flex items-center gap-0.5">
        <button
          type="button"
          title={
            recording
              ? "Press ⌘ or Ctrl and a key. Esc cancels. Backspace clears."
              : chord
                ? `Edit shortcut (${formatChords(chords)})`
                : "Set a keyboard shortcut"
          }
          onClick={() => {
            if (recording) return;
            setConflict(null);
            start();
          }}
          className={cn(
            "inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-input/90 bg-background/60 px-3 transition-colors",
            recording
              ? "border-ring/80 bg-secondary text-foreground ring-2 ring-ring/25"
              : "hover:border-foreground/20 hover:bg-background/80",
          )}
        >
          {recording ? (
            <span className="animate-pulse px-1.5 text-[12px] text-muted-foreground">Press keys…</span>
          ) : chord ? (
            <>
              <ShortcutKeys chords={chords} />
              <Pencil className="h-3 w-3 shrink-0 text-muted-foreground" aria-hidden />
            </>
          ) : (
            <span className="px-1.5 text-[12px] text-muted-foreground">Set shortcut</span>
          )}
        </button>
        {chord && !recording && (
          <button
            type="button"
            title="Remove shortcut"
            className="flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:bg-secondary hover:text-foreground"
            onClick={() => onChange(undefined)}
          >
            <X className="h-3 w-3" />
          </button>
        )}
      </div>
      {recording && conflict && <div className="max-w-[260px] text-[11px] text-destructive">{conflict}</div>}
    </div>
  );
}
