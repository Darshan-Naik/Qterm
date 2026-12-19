import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { cn } from "@/lib/utils";
import { SCHEDULE_PRESETS, WEEKDAYS, commitDraftField, type ScheduleDraft } from "./schedule";
import type { SchedulePreview } from "./useSchedulePreview";

type AutomationScheduleFieldsProps = {
  draft: ScheduleDraft;
  onChange: (draft: ScheduleDraft) => void;
  preview: SchedulePreview | null;
  className?: string;
};

/** Preset pills plus the fields each preset needs, and the next-run line. */
export function AutomationScheduleFields({ draft, onChange, preview, className }: AutomationScheduleFieldsProps) {
  const set = (patch: Partial<ScheduleDraft>) => onChange({ ...draft, ...patch });
  const commit = (field: "everyMinutes" | "hour" | "minute") => onChange(commitDraftField(draft, field));
  const timed = draft.preset === "daily" || draft.preset === "weekdays" || draft.preset === "weekly";

  return (
    <div className={cn("space-y-2.5", className)}>
      <div className="flex flex-wrap gap-1.5">
        {SCHEDULE_PRESETS.map(([id, label]) => (
          <button
            key={id}
            type="button"
            className={cn(
              "h-8 cursor-pointer rounded-lg border px-3 text-[12.5px] transition-colors",
              draft.preset === id
                ? "border-foreground/30 bg-accent font-medium text-foreground"
                : "border-input/80 text-muted-foreground hover:bg-accent/50 hover:text-foreground"
            )}
            onClick={() => set({ preset: id })}
          >
            {label}
          </button>
        ))}
      </div>
      {draft.preset === "interval" ? (
        <div className="flex items-center gap-2.5">
          <Input
            inputMode="numeric"
            value={draft.everyMinutes}
            onChange={(e) => set({ everyMinutes: e.target.value })}
            onBlur={() => commit("everyMinutes")}
            className="w-24"
            aria-label="Interval minutes"
          />
          <span className="text-[13px] text-muted-foreground">minutes</span>
        </div>
      ) : null}
      {timed ? (
        <div className="flex flex-wrap items-center gap-2 text-[13px]">
          {draft.preset === "weekly" ? (
            <NativeSelect
              value={String(draft.weekday)}
              onChange={(e) => set({ weekday: Number(e.target.value) })}
              className="w-36"
              aria-label="Day of week"
            >
              {WEEKDAYS.map((day, index) => (
                <option key={day} value={index}>
                  {day}
                </option>
              ))}
            </NativeSelect>
          ) : null}
          <Input
            inputMode="numeric"
            value={draft.hour}
            onChange={(e) => set({ hour: e.target.value })}
            onBlur={() => commit("hour")}
            className="w-20"
            aria-label="Hour"
          />
          <span className="text-muted-foreground">:</span>
          <Input
            inputMode="numeric"
            value={draft.minute}
            onChange={(e) => set({ minute: e.target.value })}
            onBlur={() => commit("minute")}
            className="w-20"
            aria-label="Minute"
          />
        </div>
      ) : null}
      {draft.preset === "cron" ? (
        <Input
          value={draft.cronExpr}
          onChange={(e) => set({ cronExpr: e.target.value })}
          className="font-mono text-[12.5px]"
          placeholder="0 9 * * 1-5"
          aria-label="Cron expression"
        />
      ) : null}
      {preview ? (
        <p className={cn("text-[12px]", preview.ok ? "text-muted-foreground" : "text-destructive")}>
          {preview.text}
        </p>
      ) : null}
    </div>
  );
}
