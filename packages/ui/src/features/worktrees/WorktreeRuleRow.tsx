import { useId, type ReactNode } from "react";
import { Switch } from "@/components/ui/switch";
import type { SettingSpec } from "@/features/settings/settingsCatalog";
import { SettingRow } from "@/features/settings/ui/SettingRow";

/** A rule to turn on, with how many worktrees it is about now: pressing that picks them in the list. */
export function WorktreeRuleRow({
  setting,
  on,
  matches,
  onChange,
  onShow,
  children,
}: {
  setting: SettingSpec;
  on: boolean;
  /** Undefined until that is known. */
  matches?: readonly string[];
  onChange: (on: boolean) => void;
  onShow: (paths: readonly string[]) => void;
  /** More to choose, before the switch. */
  children?: ReactNode;
}) {
  const id = useId();
  return (
    <SettingRow
      setting={setting}
      htmlFor={id}
      control={
        <>
          {matches?.length ? (
            <button
              type="button"
              title="Select them in the list"
              onClick={() => onShow(matches)}
              className="cursor-pointer rounded text-meta tabular-nums text-muted-foreground underline-offset-2 hover:text-foreground hover:underline focus-ring"
            >
              {matches.length === 1 ? "1 matches now" : `${matches.length} match now`}
            </button>
          ) : matches ? (
            <span className="text-meta text-muted-foreground">None match now</span>
          ) : null}
          {children}
          <Switch id={id} checked={on} onCheckedChange={onChange} aria-label={setting.label} />
        </>
      }
    />
  );
}
