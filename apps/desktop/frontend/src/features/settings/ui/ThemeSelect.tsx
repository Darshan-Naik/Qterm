import { NativeSelect } from "@/components/ui/native-select";
import { applyThemeChoice, BUILTIN_THEMES, useThemeChoices } from "@/features/extensions/themeChoices";

/** Built-in themes and those from extensions that are on, in one list. */
export function ThemeSelect() {
  const { current, extensions } = useThemeChoices();
  return (
    <NativeSelect
      aria-label="Color theme"
      value={current}
      onChange={(e) => applyThemeChoice(e.target.value)}
      wrapperClassName="w-auto shrink-0"
    >
      {BUILTIN_THEMES.map((t) => (
        <option key={t.id} value={t.id}>
          {t.label}
        </option>
      ))}
      {extensions.length ? (
        <optgroup label="Extensions">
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
