import { useId, type ReactNode } from "react";
import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";
import { errorMessage } from "@/lib/errorMessage";
import type { SettingSpec } from "../settingsCatalog";
import { SettingRow } from "./SettingRow";

/** An on/off setting; its text works it too. `onChange` may save: what it throws is shown to the user. */
export function SettingSwitchRow({
  setting,
  title,
  description,
  checked,
  disabled,
  onChange,
}: {
  setting?: SettingSpec;
  title?: string;
  description?: ReactNode;
  checked: boolean;
  disabled?: boolean;
  onChange: (on: boolean) => void | Promise<void>;
}) {
  const id = useId();
  const change = async (on: boolean) => {
    try {
      await onChange(on);
    } catch (e) {
      toast.error(errorMessage(e, "Couldn't save the setting"));
    }
  };
  return (
    <SettingRow
      setting={setting}
      title={title}
      description={description}
      htmlFor={id}
      control={
        <Switch
          id={id}
          checked={checked}
          disabled={disabled}
          onCheckedChange={(on) => void change(on)}
          aria-label={title ?? setting?.label}
        />
      }
    />
  );
}
