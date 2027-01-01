import { useRef, useState } from "react";
import { X } from "lucide-react";
import { chordFromEvent, type KeyChord } from "@/lib/shortcuts";
import { describeChordConflict } from "@/lib/snippets";
import { uiStore } from "@/store/ui";
import { cn } from "@/lib/utils";
import { ShortcutKeys } from "./ShortcutKeys";
import { useChordRecorder } from "./useChordRecorder";

const MODIFIERS = ["Meta", "Control", "Alt", "Shift"];

/** The keys that run a snippet: set, changed or taken off. */
export function SnippetShortcutButton({
  snippetId,
  chord,
  onChange,
}: {
  snippetId: string;
  chord?: KeyChord;
  onChange: (chord: KeyChord | undefined) => void;
}) {
  const [problem, setProblem] = useState("");
  const wrapRef = useRef<HTMLDivElement>(null);
  const { recording, start, stop } = useChordRecorder(wrapRef, (e) => {
    if (e.key === "Backspace" && !e.metaKey && !e.ctrlKey && !e.altKey) {
      onChange(undefined);
      return true;
    }
    const next = chordFromEvent(e);
    if (!next) {
      if (!MODIFIERS.includes(e.key)) setProblem("Shortcuts need ⌘ or Ctrl, like ⌘G.");
      return false;
    }
    const { keybindings, snippets } = uiStore.get();
    const other = describeChordConflict(next, { keybindings, snippets, exceptSnippetId: snippetId });
    if (other) {
      setProblem(`Used by ${other}`);
      return false;
    }
    onChange(next);
    return true;
  });

  return (
    <div ref={wrapRef} className="flex flex-col items-start gap-1">
      <div className="flex items-center gap-1">
        <button
          type="button"
          title={recording ? "Backspace clears. Esc cancels." : undefined}
          aria-label={recording ? "Press the new keys" : chord ? "Change the shortcut" : "Set a shortcut"}
          onClick={() => {
            setProblem("");
            if (recording) stop();
            else start();
          }}
          className={cn(
            "inline-flex h-8 min-w-28 cursor-pointer items-center justify-center rounded-md border px-2 text-xs transition-colors focus-ring",
            recording ? "border-primary/60 bg-primary/10 text-primary" : "border-input text-muted-foreground hover:bg-hover",
          )}
        >
          {recording ? "Press keys…" : chord ? <ShortcutKeys chords={[chord]} /> : "Set shortcut"}
        </button>
        {chord && !recording ? (
          <button
            type="button"
            title="Remove shortcut"
            aria-label="Remove shortcut"
            className="flex size-6 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-hover hover:text-foreground focus-ring"
            onClick={() => onChange(undefined)}
          >
            <X className="size-3" />
          </button>
        ) : null}
      </div>
      {recording && problem ? <div className="max-w-64 text-meta text-destructive">{problem}</div> : null}
    </div>
  );
}
