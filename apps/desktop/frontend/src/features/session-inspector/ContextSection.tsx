type Props = {
  used?: number | null;
  max?: number | null;
  model?: string;
};

export function ContextSection({ used, max, model }: Props) {
  const hasMeter = typeof used === "number" && typeof max === "number" && max > 0;
  const pct = hasMeter ? Math.min(100, Math.round((used / max) * 100)) : null;

  if (!hasMeter && !model) {
    return (
      <p className="text-[12px] text-muted-foreground">
        Context details appear for chat sessions when the agent reports them.
      </p>
    );
  }

  return (
    <div className="space-y-2">
      {model ? (
        <div className="grid grid-cols-[72px_1fr] gap-2 text-[12px]">
          <span className="text-muted-foreground">Model</span>
          <span className="truncate text-sidebar-foreground">{model}</span>
        </div>
      ) : null}
      {hasMeter ? (
        <div className="space-y-1">
          <div className="flex justify-between text-[11px] text-muted-foreground">
            <span>Context</span>
            <span>
              {used.toLocaleString()} / {max.toLocaleString()} ({pct}%)
            </span>
          </div>
          <div className="h-1.5 overflow-hidden rounded bg-sidebar-accent">
            <div className="h-full rounded bg-sidebar-foreground/70" style={{ width: `${pct}%` }} />
          </div>
        </div>
      ) : null}
    </div>
  );
}
