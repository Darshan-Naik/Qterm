import { NativeSelect } from "@/components/ui/native-select";
import { applyIconTheme, useIconThemes } from "@/features/extensions/iconThemes";
import { openSettings } from "@/store/ui";

const BROWSE = "browse";

/** The app's own file icons, and the sets extensions that are on bring; with none, the way to some. */
export function IconThemePicker() {
  const { current, choices } = useIconThemes();
  return (
    <NativeSelect
      aria-label="File icons"
      value={current}
      onChange={(e) => (e.target.value === BROWSE ? openSettings("extensions") : applyIconTheme(e.target.value))}
      wrapperClassName="w-auto shrink-0"
    >
      <option value="">Default</option>
      {choices.map((t) => (
        <option key={t.key} value={t.key}>
          {t.label}
        </option>
      ))}
      {choices.length === 0 ? <option value={BROWSE}>Browse icon themes</option> : null}
    </NativeSelect>
  );
}
