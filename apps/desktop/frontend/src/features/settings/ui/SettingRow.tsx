import type { ReactNode } from "react";
import { settingRowId, type SettingSpec } from "../settingsCatalog";

/**
 * One line of a page: what it is on the left, its control on the right. A
 * setting of the app's comes from the catalog (`setting`), so the search finds
 * it; only rows of things there are any number of name themselves.
 */
export function SettingRow({
  setting,
  title = setting?.label,
  description = setting?.description,
  control,
  htmlFor,
  children,
}: {
  setting?: SettingSpec;
  title?: ReactNode;
  /** Over the catalog's own, for one that follows what is picked. */
  description?: ReactNode;
  control?: ReactNode;
  /** The control's id: the text then works it too. */
  htmlFor?: string;
  /** Below the line, for what doesn't fit beside it. */
  children?: ReactNode;
}) {
  const Text = htmlFor ? "label" : "div";
  return (
    <div className="px-5 py-3.5" data-settings-row={setting ? settingRowId(setting.label) : undefined}>
      <div className="flex items-center justify-between gap-6">
        <Text htmlFor={htmlFor} className={htmlFor ? "min-w-0 flex-1 cursor-pointer" : "min-w-0 flex-1"}>
          <div className="text-sm font-medium">{title}</div>
          {description ? <div className="mt-0.5 text-xs leading-relaxed text-muted-foreground">{description}</div> : null}
        </Text>
        {control ? <div className="flex shrink-0 items-center gap-2">{control}</div> : null}
      </div>
      {children}
    </div>
  );
}
