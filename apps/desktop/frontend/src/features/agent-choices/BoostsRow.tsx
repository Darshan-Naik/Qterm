import { Zap } from "lucide-react";
import { cn } from "@/lib/utils";
import { DoubleSpark } from "./DoubleSpark";
import type { ChatBoosts, PickerModel } from "./modelRows";

type BoostsRowProps = {
  /** The one in force; null when it isn't known. */
  model: PickerModel | null;
  boosts: ChatBoosts;
  onChange: (next: ChatBoosts) => void;
};

/** Stands in where the model has no faster speed. */
const NO_SPEEDS = [{ id: "", label: "Fast" }];

const segment = (on: boolean) =>
  cn(
    "inline-flex h-6 items-center gap-1 rounded px-2 text-[11px] transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-45",
    on ? "bg-accent text-foreground" : "text-muted-foreground"
  );

/**
 * Along the bottom of the picker, for an agent that has any of these: how fast
 * it answers, and ultracode. Stays put from model to model, with what one lacks
 * greyed.
 */
export function BoostsRow({ model, boosts, onChange }: BoostsRowProps) {
  const speeds = model?.speeds ?? [];
  const speed = speeds.find((s) => s.id === boosts.speed)?.id;
  const ultracode = Boolean(model?.ultracode && boosts.ultracode);
  return (
    <div
      // Enter presses these, not the model the list is on.
      onKeyDown={(event) => {
        if (event.key !== "Escape" && event.key !== "Tab") event.stopPropagation();
      }}
      className="flex shrink-0 items-center gap-2 border-t border-border/60 px-2.5 py-1.5"
    >
      <div role="radiogroup" aria-label="Speed" className="flex rounded-md bg-muted/40 p-0.5">
        <button
          type="button"
          role="radio"
          aria-checked={!speed}
          onClick={() => onChange({ ...boosts, speed: undefined })}
          className={segment(!speed)}
        >
          Standard
        </button>
        {(speeds.length > 0 ? speeds : NO_SPEEDS).map(({ id, label }) => (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={Boolean(id) && speed === id}
            disabled={!id}
            title="Faster answers at a higher cost"
            onClick={() => onChange({ ...boosts, speed: id })}
            className={segment(Boolean(id) && speed === id)}
          >
            <Zap className="size-3 fill-current" />
            {label}
          </button>
        ))}
      </div>
      <div className="flex rounded-md bg-muted/40 p-0.5">
        <button
          type="button"
          aria-pressed={ultracode}
          disabled={!model?.ultracode}
          title="Splits work over many agents; uses much more of your limit"
          onClick={() => onChange({ ...boosts, ultracode: !ultracode })}
          className={segment(ultracode)}
        >
          <DoubleSpark className="size-3" />
          Ultracode
        </button>
      </div>
    </div>
  );
}
