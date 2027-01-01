import { Kbd } from "@/components/ui/kbd";
import { shortcutLabelFor } from "@/lib/shortcuts";
import { useUI } from "@/store/ui";
import { SETTINGS } from "../settingsCatalog";

/** What zoom does, with the keys it is on. */
export function ZoomHint() {
  const keybindings = useUI((s) => s.keybindings);
  return (
    <span className="flex flex-wrap items-center gap-1.5">
      {SETTINGS.uiZoom.description}
      {(["zoomIn", "zoomOut", "zoomReset"] as const).map((id) => (
        <Kbd key={id}>{shortcutLabelFor(id, keybindings)}</Kbd>
      ))}
    </span>
  );
}
