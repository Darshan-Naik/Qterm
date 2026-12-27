import { effortLabel } from "@/features/chat/composer/effortLabel";
import { cn } from "@/lib/utils";

type EffortBarProps = {
  efforts: readonly string[];
  /** Unset runs at the agent's own default. */
  value?: string;
  /** What that is, when the agent says. */
  defaultEffort?: string;
  /** "" for the default. */
  onPick: (effort: string) => void;
};

/** How hard the model in force thinks, along the bottom of the picker. */
export function EffortBar({ efforts, value = "", defaultEffort, onPick }: EffortBarProps) {
  return (
    <div className="flex items-center gap-2 border-t border-border/60 px-2.5 py-2">
      <span className="shrink-0 text-[11px] text-muted-foreground">Effort</span>
      <div role="radiogroup" aria-label="Reasoning effort" className="flex min-w-0 flex-1 gap-0.5">
        {["", ...efforts].map((level) => (
          <button
            key={level}
            type="button"
            role="radio"
            aria-checked={level === value}
            title={level || !defaultEffort ? undefined : `Default (${effortLabel(defaultEffort)})`}
            onClick={() => onPick(level)}
            className={cn(
              "min-w-0 flex-auto truncate rounded-md px-1.5 py-1 text-[11px] transition-colors",
              level === value
                ? "bg-primary/15 font-medium text-primary"
                : "text-muted-foreground hover:bg-accent hover:text-foreground"
            )}
          >
            {level ? effortLabel(level) : "Default"}
          </button>
        ))}
      </div>
    </div>
  );
}
