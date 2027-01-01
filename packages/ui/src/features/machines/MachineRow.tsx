import type { ReactNode } from "react";
import { SettingRow } from "@/features/settings/ui/SettingRow";

/**
 * A row of one machine's page. There are as many of it as there are machines, so
 * it has no place in the settings catalog, and the search leads to the list.
 */
export function MachineRow({
  name,
  hint,
  control,
  children,
}: {
  name: ReactNode;
  hint?: ReactNode;
  control?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <SettingRow title={name} description={hint} control={control}>
      {children}
    </SettingRow>
  );
}
