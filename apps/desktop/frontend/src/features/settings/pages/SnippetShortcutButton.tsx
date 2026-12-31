import { useRef, useState } from "react";
import { Pencil, X } from "lucide-react";
import { IconButton } from "@/components/ui/icon-button";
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
            "inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md border border-input bg-background px-2.5 transition-colors focus-ring",
            recording
              ? "border-ring bg-secondary text-foreground ring-2 ring-ring/25"
              : "hover:bg-hover",
          )}
        >
          {recording ? (
            <span className="animate-pulse px-1 text-xs text-muted-foreground">Press keys…</span>
          ) : chord ? (
            <>
              <ShortcutKeys chords={chords} />
              <Pencil className="size-3 shrink-0 text-muted-foreground" aria-hidden />
            </>
          ) : (
            <span className="px-1 text-xs text-muted-foreground">Set shortcut</span>
          )}
        </button>
        {chord && !recording && (
          <IconButton size="md" label="Remove shortcut" onClick={() => onChange(undefined)}>
            <X />
          </IconButton>
        )}
      </div>
      {recording && conflict && <div className="max-w-[260px] text-meta text-destructive">{conflict}</div>}
    </div>
  );
}
