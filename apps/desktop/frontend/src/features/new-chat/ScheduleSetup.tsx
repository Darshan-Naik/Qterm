import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import {
  TimingFields,
  DEFAULT_TIMING_DRAFT,
  type ExpiryChoice,
  type TimingDraft,
  type TimingPreview,
} from "@/features/schedules";
import { SetupRow } from "./SetupRow";

export type ScheduleSetupState = {
  name: string;
  timing: TimingDraft;
  sessionMode: string;
  notify: string;
  expiry: ExpiryChoice;
};

export const DEFAULT_SCHEDULE_SETUP: ScheduleSetupState = {
  name: "",
  timing: DEFAULT_TIMING_DRAFT,
  sessionMode: "same",
  notify: "on-alert",
  expiry: "7d",
};

type ScheduleSetupProps = {
  value: ScheduleSetupState;
  onChange: (patch: Partial<ScheduleSetupState>) => void;
  /** What the name falls back to when left empty. */
  namePlaceholder: string;
  preview: TimingPreview | null;
};

/** A schedule's settings the prompt box doesn't cover. */
export function ScheduleSetup({ value, onChange, namePlaceholder, preview }: ScheduleSetupProps) {
  return (
    <div className="flex flex-col gap-3">
      <SetupRow label="Name">
        <Input
          value={value.name}
          onChange={(e) => onChange({ name: e.target.value })}
          placeholder={namePlaceholder || "Morning status"}
          aria-label="Name"
        />
      </SetupRow>
      <SetupRow label="Runs">
        <TimingFields
          draft={value.timing}
          onChange={(timing) => onChange({ timing })}
          preview={preview}
        />
      </SetupRow>
      <SetupRow label="Session">
        <NativeSelect
          wrapperClassName="max-w-xs"
          value={value.sessionMode}
          onChange={(e) => onChange({ sessionMode: e.target.value })}
          aria-label="Session"
        >
          <option value="same">Same session</option>
          <option value="fresh">Fresh each run</option>
        </NativeSelect>
      </SetupRow>
      <SetupRow label="Notify">
        <NativeSelect
          wrapperClassName="max-w-xs"
          value={value.notify}
          onChange={(e) => onChange({ notify: e.target.value })}
          aria-label="Notify"
        >
          <option value="on-alert">On alert</option>
          <option value="always">Always</option>
          <option value="never">Never</option>
        </NativeSelect>
      </SetupRow>
      {/* A one-off is over after its run. */}
      {value.timing.preset === "once" ? null : (
        <SetupRow label="Stops">
          <NativeSelect
            wrapperClassName="max-w-xs"
            value={value.expiry}
            onChange={(e) => onChange({ expiry: e.target.value as ExpiryChoice })}
            aria-label="Stops"
          >
            <option value="1d">After 1 day</option>
            <option value="7d">In 7 days</option>
            <option value="30d">In 30 days</option>
            <option value="never">Never</option>
          </NativeSelect>
        </SetupRow>
      )}
    </div>
  );
}
