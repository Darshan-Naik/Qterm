import { toast } from "sonner";
import { Segmented } from "@/components/ui/segmented";
import { errorMessage } from "@/lib/errorMessage";
import type { SettingSpec } from "../settingsCatalog";

/** Two to four choices for a setting's row. `onChange` may save: what it throws is shown to the user. */
export function SettingSegmented<T extends string>({
  setting,
  value,
  options,
  disabled,
  onChange,
}: {
  setting: SettingSpec;
  value: T;
  options: readonly { value: T; label: string }[];
  disabled?: boolean;
  onChange: (value: T) => void | Promise<void>;
}) {
  const change = async (next: T) => {
    try {
      await onChange(next);
    } catch (e) {
      toast.error(errorMessage(e, "Couldn't save the setting"));
    }
  };
  return (
    <Segmented
      label={setting.label}
      value={value}
      options={options}
      disabled={disabled}
      onChange={(next) => void change(next)}
    />
  );
}
