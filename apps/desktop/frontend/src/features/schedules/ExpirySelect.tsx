import { NativeSelect } from "@/components/ui/native-select";
import { formatRunTimestamp } from "./format";
import { EXPIRY_LABELS } from "./options";
import type { ExpiryChoice } from "./timing";

type ExpirySelectProps = {
  value: ExpiryChoice;
  onChange: (value: ExpiryChoice) => void;
  /** When the schedule being edited stops now; it can stay so. */
  current?: number | null;
};

/** When a schedule stops by itself. */
export function ExpirySelect({ value, onChange, current }: ExpirySelectProps) {
  return (
    <NativeSelect value={value} onChange={(e) => onChange(e.target.value as ExpiryChoice)} aria-label="Stop">
      {current ? <option value="keep">{formatRunTimestamp(current)} (unchanged)</option> : null}
      {Object.entries(EXPIRY_LABELS).map(([id, label]) => (
        <option key={id} value={id}>
          {label}
        </option>
      ))}
    </NativeSelect>
  );
}
