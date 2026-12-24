import { NativeSelect } from "@/components/ui/native-select";
import { applyThemeChoice, useThemeChoices } from "./themeChoices";

/** Built-in themes and those from extensions that are on, in one list. */
export function ThemePicker() {
  const { current, builtin, extensions } = useThemeChoices();
  return (
    <NativeSelect
      aria-label="Theme"
      value={current}
      onChange={(e) => applyThemeChoice(e.target.value)}
      wrapperClassName="w-auto shrink-0"
    >
      {builtin.map((t) => (
        <option key={t.key} value={t.key}>
          {t.label}
        </option>
      ))}
      {extensions.length > 0 ? (
        <optgroup label="From extensions">
          {extensions.map((t) => (
            <option key={t.key} value={t.key}>
              {t.label}
            </option>
          ))}
        </optgroup>
      ) : null}
    </NativeSelect>
  );
}
