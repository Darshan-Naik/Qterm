import { shortcutLabelFor, type ShortcutId } from "@/lib/shortcuts";
import { useUI } from "@/store/ui";

/** Current display label for a rebindable shortcut ("" when unbound). */
export function useShortcutLabel(id: ShortcutId): string {
  const keybindings = useUI((s) => s.keybindings);
  return shortcutLabelFor(id, keybindings);
}
