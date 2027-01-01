export type PaletteHint = { keys: string; label: string };

export const PICK_HINTS: readonly PaletteHint[] = [
  { keys: "↑↓", label: "Navigate" },
  { keys: "↵", label: "Select" },
  { keys: "Esc", label: "Close" },
];

/** The keys a palette answers to, in one quiet line under it. */
export function PaletteHints({ hints = PICK_HINTS }: { hints?: readonly PaletteHint[] }) {
  return (
    <div className="flex pointer-coarse:hidden shrink-0 items-center gap-3 border-t border-border/60 bg-muted/20 px-3.5 py-1.5 text-meta text-muted-foreground">
      {hints.map((hint) => (
        <span key={hint.label} className="inline-flex items-center gap-1">
          <kbd className="font-sans text-micro">{hint.keys}</kbd>
          {hint.label}
        </span>
      ))}
    </div>
  );
}
