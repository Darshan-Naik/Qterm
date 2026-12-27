import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import {
  AutomationScheduleFields,
  DEFAULT_SCHEDULE_DRAFT,
  type ExpiryChoice,
  type ScheduleDraft,
  type SchedulePreview,
} from "@/features/automations";
import { SetupRow } from "./SetupRow";

export type AutomationSetupState = {
  name: string;
  schedule: ScheduleDraft;
  sessionMode: string;
  notify: string;
  expiry: ExpiryChoice;
};

export const DEFAULT_AUTOMATION_SETUP: AutomationSetupState = {
  name: "",
  schedule: DEFAULT_SCHEDULE_DRAFT,
  sessionMode: "same",
  notify: "on-alert",
  expiry: "7d",
};

type AutomationSetupProps = {
  value: AutomationSetupState;
  onChange: (patch: Partial<AutomationSetupState>) => void;
  /** What the name falls back to when left empty. */
  namePlaceholder: string;
  preview: SchedulePreview | null;
};

/** An automation's settings the prompt box doesn't cover. */
export function AutomationSetup({ value, onChange, namePlaceholder, preview }: AutomationSetupProps) {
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
        <AutomationScheduleFields
          draft={value.schedule}
          onChange={(schedule) => onChange({ schedule })}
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
    </div>
  );
}
