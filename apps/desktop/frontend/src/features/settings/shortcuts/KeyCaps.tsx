/** Keys as they look on the keyboard, one cap each. */
export function KeyCaps({ keys }: { keys: string[] }) {
  return (
    <span className="inline-flex items-center gap-0.75">
      {keys.map((key, i) => (
        <kbd
          key={i}
          className="inline-flex h-5.5 min-w-5.5 items-center justify-center rounded-md border border-border/80 bg-secondary px-1.5 font-sans text-xs font-medium leading-none text-foreground/90"
        >
          {key}
        </kbd>
      ))}
    </span>
  );
}
