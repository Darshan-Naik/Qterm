import type { ReactNode } from "react";
import { Minus, Plus } from "lucide-react";

const STEP =
  "inline-flex size-6 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-hover hover:text-foreground focus-ring disabled:cursor-default disabled:opacity-30 disabled:hover:bg-transparent";

/** A size moved a step at a time, with a way back to where it started. */
export function Stepper({
  label,
  value,
  step,
  min,
  max,
  start,
  format,
  onChange,
}: {
  label: string;
  value: number;
  step: number;
  min: number;
  max: number;
  /** Where it starts out. */
  start: number;
  format: (value: number) => ReactNode;
  onChange: (value: number) => void;
}) {
  return (
    <>
      {value !== start ? (
        <button
          type="button"
          onClick={() => onChange(start)}
          className="cursor-pointer rounded text-meta text-muted-foreground underline-offset-2 hover:text-foreground hover:underline focus-ring"
        >
          Reset
        </button>
      ) : null}
      <div role="group" aria-label={label} className="inline-flex items-center gap-1 rounded-lg border border-border/60 bg-muted/40 p-0.5">
        <button type="button" aria-label="Decrease" className={STEP} disabled={value <= min} onClick={() => onChange(value - step)}>
          <Minus className="size-3.5" />
        </button>
        <span className="min-w-13 text-center font-mono text-xs tabular-nums">{format(value)}</span>
        <button type="button" aria-label="Increase" className={STEP} disabled={value >= max} onClick={() => onChange(value + step)}>
          <Plus className="size-3.5" />
        </button>
      </div>
    </>
  );
}
