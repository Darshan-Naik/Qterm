import type { KeyChord } from "@/lib/shortcuts";
import { ShortcutKeys } from "../ui/ShortcutKeys";

type ComposerShortcut = { label: string; description?: string; chords: KeyChord[] };

/** Keys the chat box handles itself. Not rebindable, listed so they can be found. */
const COMPOSER_SHORTCUTS: ComposerShortcut[] = [
  { label: "Send", description: "Mid-turn, the agent takes it after its current step", chords: [{ key: "Enter" }] },
  { label: "Queue for after the turn", description: "While the agent works", chords: [{ key: "Tab" }] },
  { label: "New line", chords: [{ key: "Enter", shift: true }] },
  { label: "Send the oldest queued message now", description: "With the box empty", chords: [{ key: "Enter" }] },
  {
    label: "Stop the agent",
    description: "Brings back the last message if it wasn't used yet",
    chords: [{ key: "Escape" }],
  },
  {
    label: "Stash the prompt",
    description: "With the box empty, brings one back",
    chords: [{ key: "s", metaOrCtrl: true }],
  },
  {
    label: "Go to the waiting request",
    description: "With one waiting and the box empty; Esc returns to the box",
    chords: [{ key: "Enter", metaOrCtrl: true }],
  },
  {
    label: "Deny the waiting request",
    description: "With one waiting and the box empty",
    chords: [{ key: "Backspace", metaOrCtrl: true }],
  },
  {
    label: "Submit answer",
    description: "On a question card",
    chords: [{ key: "Enter" }],
  },
  { label: "Close the /, @ or # menu", description: "Keeps what you typed", chords: [{ key: "Escape" }] },
  { label: "Use the suggestion", description: "With the box empty", chords: [{ key: "Tab" }] },
  { label: "Earlier messages", chords: [{ key: "ArrowUp" }, { key: "ArrowDown" }] },
];

export function ComposerShortcutRows() {
  return (
    <>
      {COMPOSER_SHORTCUTS.map((s) => (
        <div key={s.label} className="flex items-center gap-3 px-4 py-2.5">
          <div className="min-w-0 flex-1">
            <div className="text-sm font-medium leading-snug">{s.label}</div>
            {s.description ? (
              <div className="mt-0.5 text-xs leading-snug text-muted-foreground">{s.description}</div>
            ) : null}
          </div>
          <span className="shrink-0 px-1.5">
            <ShortcutKeys chords={s.chords} />
          </span>
        </div>
      ))}
    </>
  );
}
