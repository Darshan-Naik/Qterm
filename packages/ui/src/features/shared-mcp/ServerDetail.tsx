import type { ReactNode } from "react";
import { SettingRow } from "@/features/settings/ui/SettingRow";

/**
 * A row of one server's page. There are as many of it as there are servers, so
 * it has no place in the settings catalog, and the search leads to the list.
 */
export function ServerDetail({ name, hint, control, children }: { name: ReactNode; hint?: ReactNode; control?: ReactNode; children?: ReactNode }) {
  return (
    <SettingRow title={name} description={hint} control={control}>
      {children}
    </SettingRow>
  );
}
