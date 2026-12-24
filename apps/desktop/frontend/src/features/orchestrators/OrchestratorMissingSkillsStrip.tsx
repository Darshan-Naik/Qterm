import { Sparkles } from "lucide-react";
import type { OrchestratorMissingSkills } from "./useOrchestrators";

/** Skills a seat was told to use and hasn't yet; the orchestrator can't finish until they're used. */
export function OrchestratorMissingSkillsStrip({
  missing,
  onSelect,
}: {
  missing: OrchestratorMissingSkills[];
  onSelect?: (sessionId: string) => void;
}) {
  if (missing.length === 0) return null;
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-b border-border/60 bg-amber-500/[0.06] px-4 py-1.5 text-[11.5px]">
      <span className="inline-flex items-center gap-1.5 font-medium text-amber-600 dark:text-amber-400">
        <Sparkles className="size-3.5" />
        Skills not used yet
      </span>
      {missing.map((m) => (
        <button
          key={m.sessionId}
          type="button"
          className="min-w-0 truncate text-muted-foreground hover:text-foreground"
          onClick={() => onSelect?.(m.sessionId)}
        >
          <span className="text-foreground/85">{m.name}</span>: {m.skills.join(", ")}
        </button>
      ))}
    </div>
  );
}
