/** How many notes (or whatever `noun` says) wait on a file, beside its name. */
export function NoteCount({ count, noun = "note" }: { count: number; noun?: string }) {
  if (count === 0) return null;
  return (
    <span
      aria-label={`${count} ${noun}${count === 1 ? "" : "s"}`}
      className="shrink-0 rounded bg-primary/15 px-1 text-[10px] tabular-nums text-primary"
    >
      {count}
    </span>
  );
}
