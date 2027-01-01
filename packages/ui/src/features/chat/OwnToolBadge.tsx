/**
 * The mark on a step the app itself did for the agent: its icon and its name, so
 * what the app can do is seen as the app's.
 */
export function OwnToolBadge() {
  return (
    <span className="pointer-events-none inline-flex h-5 shrink-0 items-center gap-1 rounded-full bg-foreground/8 pl-0.5 pr-2 text-meta font-semibold text-foreground ring-1 ring-inset ring-border/60">
      <img src="/icon.svg" alt="" draggable={false} className="size-4 scale-110" />
      Qterm
    </span>
  );
}
