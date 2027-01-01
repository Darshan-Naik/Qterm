import { Activity, Terminal } from "lucide-react";
import { cn } from "@/lib/utils";

export type InspectorView = "network" | "console";

export const INSPECTOR_VIEWS = [
  { id: "network", label: "Network", icon: Activity },
  { id: "console", label: "Console", icon: Terminal },
] as const;

type InspectorTabsProps = {
  view: InspectorView;
  /** How many went wrong in each. */
  errors: Record<InspectorView, number>;
  onView: (view: InspectorView) => void;
};

/** Which of a page's logs is on show. */
export function InspectorTabs({ view, errors, onView }: InspectorTabsProps) {
  return (
    <div role="tablist" aria-label="Inspector" className="flex shrink-0 items-center gap-0.5">
      {INSPECTOR_VIEWS.map(({ id, label, icon: Icon }) => (
        <button
          key={id}
          type="button"
          role="tab"
          aria-selected={view === id}
          onClick={() => onView(id)}
          className={cn(
            "inline-flex h-6 items-center gap-1 rounded-md px-2 text-meta font-medium transition-colors focus-ring",
            view === id ? "bg-accent text-accent-foreground" : "text-muted-foreground hover:bg-hover hover:text-foreground"
          )}
        >
          <Icon className="size-3 shrink-0" />
          {label}
          {errors[id] > 0 ? <span className="tabular-nums text-status-error">{errors[id]}</span> : null}
        </button>
      ))}
    </div>
  );
}
