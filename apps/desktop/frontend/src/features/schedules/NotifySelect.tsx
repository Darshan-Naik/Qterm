import { NativeSelect } from "@/components/ui/native-select";
import { NOTIFY_LABELS } from "./options";

/** When a run is news to the user. */
export function NotifySelect({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <NativeSelect value={value} onChange={(e) => onChange(e.target.value)} aria-label="Notify">
      {Object.entries(NOTIFY_LABELS).map(([id, label]) => (
        <option key={id} value={id}>
          {label}
        </option>
      ))}
    </NativeSelect>
  );
}
