/** How many notes wait on a file, beside its name. */
export function NoteCount({ count }: { count: number }) {
  if (count === 0) return null;
  return (
    <span
      aria-label={`${count} ${count === 1 ? "note" : "notes"}`}
      className="shrink-0 rounded bg-primary/15 px-1 text-[10px] tabular-nums text-primary"
    >
      {count}
    </span>
  );
}
