import { useCallback, useRef } from "react";
import { confirm } from "@/lib/confirm";
import { chordFromEvent, effectiveChords, isCustomized, type KeyChord, type ShortcutId } from "@/lib/shortcuts";
import { resetKeybinding, setKeybinding, uiStore, useUI } from "@/store/ui";
import { ChordButton } from "./ChordButton";
import { ShortcutLine } from "./ShortcutLine";
import { takenBy, type ShortcutHolders } from "./takenChord";
import { useChordRecorder } from "./useChordRecorder";

const BARE = (e: KeyboardEvent) => !e.metaKey && !e.ctrlKey && !e.altKey;

/** One of the app's shortcuts, and new keys for it. Keys never go to two things without the user saying so. */
export function ShortcutRow({
  id,
  label,
  description,
  holders,
}: {
  id: ShortcutId;
  label: string;
  description?: string;
  holders: ShortcutHolders;
}) {
  const customized = useUI((s) => isCustomized(id, s.keybindings));
  const chords = useUI((s) => effectiveChords(id, s.keybindings));
  const rowRef = useRef<HTMLDivElement>(null);

  const { recording, start, stop } = useChordRecorder(rowRef, (e) => {
    if (BARE(e) && e.key === "Backspace") {
      void resetKeybinding(id);
      return true;
    }
    const chord = chordFromEvent(e);
    if (chord) void give(chord);
    return chord !== null;
  });

  const give = useCallback(
    async (chord: KeyChord) => {
      const taken = takenBy(chord, id, holders);
      if (taken) {
        const sure = await confirm({
          title: `Already used by “${taken.label}”`,
          description: taken.words,
          confirmLabel: taken.shortcut ? "Replace" : "Use anyway",
        });
        // No: back to listening, for other keys.
        if (!sure) return start();
        // A default steps aside for keys the user picked; keys they gave the other one are let go of.
        if (taken.shortcut && isCustomized(taken.shortcut, uiStore.get().keybindings)) await resetKeybinding(taken.shortcut);
      }
      await setKeybinding(id, [chord]);
    },
    [id, holders, start],
  );

  return (
    <ShortcutLine
      ref={rowRef}
      label={label}
      note={recording ? "Backspace puts back the default. Esc cancels." : description}
      active={recording}
    >
      <ChordButton
        label={label}
        chords={chords}
        recording={recording}
        onToggle={recording ? stop : start}
        onReset={customized ? () => void resetKeybinding(id) : undefined}
      />
    </ShortcutLine>
  );
}
