import type { ReactNode } from "react";
import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";
import { errorMessage } from "@/lib/errorMessage";
import { SettingRow } from "./SettingRow";

/** An on/off setting. `onChange` may save; what it throws is shown to the user. */
export function SettingSwitchRow({
  title,
  description,
  checked,
  onChange,
}: {
  title: string;
  description?: ReactNode;
  checked: boolean;
  onChange: (on: boolean) => void | Promise<void>;
}) {
  const change = async (on: boolean) => {
    try {
      await onChange(on);
    } catch (e) {
      toast.error(errorMessage(e, "Could not save the setting"));
    }
  };
  return (
    <SettingRow
      title={title}
      description={description}
      control={<Switch checked={checked} onCheckedChange={(on) => void change(on)} aria-label={title} />}
    />
  );
}
