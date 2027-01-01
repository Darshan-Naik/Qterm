import type { InfoRow } from "./fixedShortcuts";
import { KeyCaps } from "./KeyCaps";
import { ShortcutLine } from "./ShortcutLine";

/** Keys that can't be changed, listed so they can be found. */
export function FixedShortcutRow({ row }: { row: InfoRow }) {
  return (
    <ShortcutLine label={row.label} note={row.description}>
      <KeyCaps keys={row.keys} />
      {row.altKeys ? (
        <>
          <span className="px-0.5 text-micro text-muted-foreground">or</span>
          <KeyCaps keys={row.altKeys} />
        </>
      ) : null}
    </ShortcutLine>
  );
}
