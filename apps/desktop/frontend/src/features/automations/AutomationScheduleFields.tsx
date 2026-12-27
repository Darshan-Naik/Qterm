import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { cn } from "@/lib/utils";
import { cronInWords } from "./cronWords";
import { SCHEDULE_PRESETS, WEEKDAYS, commitDraft, type IntervalUnit, type ScheduleDraft } from "./schedule";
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
  const commit = () => onChange(commitDraft(draft));
  const words = draft.preset === "cron" && preview?.ok ? cronInWords(draft.cronExpr) : null;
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
            value={draft.every}
            onChange={(e) => set({ every: e.target.value })}
            onBlur={commit}
            className="w-20"
            aria-label="Interval"
          />
          <NativeSelect
            value={draft.unit}
            onChange={(e) => set({ unit: e.target.value as IntervalUnit })}
            wrapperClassName="w-32"
            aria-label="Interval unit"
          >
            <option value="minutes">minutes</option>
            <option value="hours">hours</option>
          </NativeSelect>
        </div>
      ) : null}
      {timed ? (
        <div className="flex flex-wrap items-center gap-2 text-[13px]">
          {draft.preset === "weekly" ? (
            <NativeSelect
              value={String(draft.weekday)}
              onChange={(e) => set({ weekday: Number(e.target.value) })}
              wrapperClassName="w-36"
              aria-label="Day of week"
            >
              {WEEKDAYS.map((day, index) => (
                <option key={day} value={index}>
                  {day}
                </option>
              ))}
            </NativeSelect>
          ) : null}
          <span className="text-muted-foreground">at</span>
          <Input
            type="time"
            value={draft.time}
            onChange={(e) => set({ time: e.target.value })}
            onBlur={commit}
            className="w-32"
            aria-label="Time"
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
          {words ? `${words}. ${preview.text}` : preview.text}
        </p>
      ) : null}
    </div>
  );
}
