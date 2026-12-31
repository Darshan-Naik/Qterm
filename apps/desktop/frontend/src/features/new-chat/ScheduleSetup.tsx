import { Input } from "@/components/ui/input";
import {
  ExpirySelect,
  NotifySelect,
  ScheduleAccessHint,
  SessionModeField,
  TimingFields,
  type ScheduleExecution,
  type TimingPreview,
} from "@/features/schedules";
import { FormRow } from "@/components/form/FormRow";
import type { ScheduleSetupState } from "./setupDefaults";

type ScheduleSetupProps = {
  value: ScheduleSetupState;
  onChange: (patch: Partial<ScheduleSetupState>) => void;
  /** What the name falls back to when left empty. */
  namePlaceholder: string;
  preview: TimingPreview | null;
  execution: ScheduleExecution | null;
};

/** A schedule's settings the prompt box doesn't cover. */
export function ScheduleSetup({ value, onChange, namePlaceholder, preview, execution }: ScheduleSetupProps) {
  return (
    <div className="flex flex-col gap-3">
      <FormRow label="Name">
        <Input
          value={value.name}
          onChange={(e) => onChange({ name: e.target.value })}
          placeholder={namePlaceholder || "Morning status"}
          aria-label="Name"
        />
      </FormRow>
      <FormRow label="Runs">
        <TimingFields
          draft={value.timing}
          onChange={(timing) => onChange({ timing })}
          preview={preview}
        />
      </FormRow>
      <FormRow label="Session" compact>
        <SessionModeField value={value.sessionMode} onChange={(sessionMode) => onChange({ sessionMode })} />
      </FormRow>
      <FormRow label="Notify">
        <NotifySelect value={value.notify} onChange={(notify) => onChange({ notify })} />
      </FormRow>
      {/* A one-off is over after its run. */}
      {value.timing.preset === "once" ? null : (
        <FormRow label="Stop">
          <ExpirySelect value={value.expiry} onChange={(expiry) => onChange({ expiry })} />
        </FormRow>
      )}
      {execution ? (
        <div className="pl-24">
          <ScheduleAccessHint execution={execution} isNew />
        </div>
      ) : null}
    </div>
  );
}
