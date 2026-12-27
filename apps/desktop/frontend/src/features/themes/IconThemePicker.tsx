import { NativeSelect } from "@/components/ui/native-select";
import { applyIconTheme, useIconThemes } from "@/features/extensions/iconThemes";

/** The app's own file icons, and the sets extensions that are on bring. */
export function IconThemePicker() {
  const { current, choices } = useIconThemes();
  return (
    <NativeSelect
      aria-label="File icons"
      value={current}
      onChange={(e) => applyIconTheme(e.target.value)}
      wrapperClassName="w-auto shrink-0"
    >
      <option value="">Default</option>
      {choices.map((t) => (
        <option key={t.key} value={t.key}>
          {t.label}
        </option>
      ))}
    </NativeSelect>
  );
}
