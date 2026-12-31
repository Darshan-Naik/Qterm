import { Fragment } from "react";
import { chordKeys, formatChords, type KeyChord } from "@/lib/shortcuts";
import { KeyCaps } from "./KeyCaps";

/** A shortcut's keys, or each of the ways to press it. */
export function ShortcutKeys({ chords }: { chords: KeyChord[] }) {
  return (
    <span className="inline-flex items-center gap-1 whitespace-nowrap" aria-label={formatChords(chords)}>
      {chords.map((chord, i) => (
        <Fragment key={i}>
          {i > 0 ? <span className="px-0.5 text-micro text-muted-foreground">or</span> : null}
          <KeyCaps keys={chordKeys(chord)} />
        </Fragment>
      ))}
    </span>
  );
}
