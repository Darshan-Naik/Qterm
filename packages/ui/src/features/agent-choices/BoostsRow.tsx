import { Segmented } from "@/components/ui/segmented";
import { cn } from "@/lib/utils";
import { DoubleSpark } from "./DoubleSpark";
import type { ChatBoosts, PickerModel } from "./modelRows";

type BoostsRowProps = {
  /** The one in force; null when it isn't known. */
  model: PickerModel | null;
  boosts: ChatBoosts;
  onChange: (next: ChatBoosts) => void;
};

const STANDARD = "";
const COSTS_MORE = "Faster answers at a higher cost";
/** Stands in where the model has no faster speed. */
const NO_SPEEDS = [{ id: "fast", label: "Fast" }];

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
      <Segmented
        label="Speed"
        value={speed ?? STANDARD}
        disabled={speeds.length === 0}
        options={[
          { value: STANDARD, label: "Standard" },
          ...(speeds.length > 0 ? speeds : NO_SPEEDS).map(({ id, label }) => ({ value: id, label, hint: COSTS_MORE })),
        ]}
        onChange={(next) => onChange({ ...boosts, speed: next || undefined })}
      />
      <div className="flex rounded-lg border border-border/80 bg-muted/60 p-0.5">
        <button
          type="button"
          aria-pressed={ultracode}
          disabled={!model?.ultracode}
          title="Splits work over many agents; uses much more of your limit"
          onClick={() => onChange({ ...boosts, ultracode: !ultracode })}
          className={cn(
            "inline-flex items-center gap-1 rounded-md px-2.5 py-0.5 text-xs font-medium transition-colors hover:text-foreground focus-ring disabled:pointer-events-none disabled:opacity-45",
            ultracode ? "bg-accent text-foreground ring-1 ring-border/70" : "text-muted-foreground"
          )}
        >
          <DoubleSpark className="size-3" />
          Ultracode
        </button>
      </div>
    </div>
  );
}
