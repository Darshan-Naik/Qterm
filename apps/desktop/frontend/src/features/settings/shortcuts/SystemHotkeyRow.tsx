import { useRef } from "react";
import { chordFromEvent, chordId } from "@/lib/shortcuts";
import { settingRowId, type SettingSpec } from "../settingsCatalog";
import { ChordButton } from "./ChordButton";
import { ShortcutLine } from "./ShortcutLine";
import { saveSystemHotkey, type SystemHotkey } from "./systemHotkeys";
import { useChordRecorder } from "./useChordRecorder";

/** One shortcut that works from any app: new keys for it, off, or the default again. */
export function SystemHotkeyRow({ hotkey, setting }: { hotkey: SystemHotkey; setting: SettingSpec }) {
  const rowRef = useRef<HTMLDivElement>(null);
  const chord = hotkey.chord ?? null;
  const customized = !chord || chordId(chord) !== chordId(hotkey.default);
  const { recording, start, stop } = useChordRecorder(rowRef, (e) => {
    if (e.key === "Backspace" || e.key === "Delete") {
      void saveSystemHotkey(hotkey.id, null);
      return true;
    }
    const next = chordFromEvent(e, { anywhere: true });
    if (next) void saveSystemHotkey(hotkey.id, next);
    return next !== null;
  });

  return (
    <ShortcutLine
      ref={rowRef}
      rowId={settingRowId(setting.label)}
      label={setting.label}
      note={
        recording
          ? "Backspace turns it off. Esc cancels."
          : hotkey.taken
            ? "Another app uses these keys. Pick different ones."
            : setting.description
      }
      warning={hotkey.taken && !recording}
      active={recording}
    >
      <ChordButton
        label={setting.label}
        chords={chord ? [chord] : []}
        recording={recording}
        onToggle={recording ? stop : start}
        onReset={customized ? () => void saveSystemHotkey(hotkey.id, hotkey.default) : undefined}
      />
    </ShortcutLine>
  );
}
