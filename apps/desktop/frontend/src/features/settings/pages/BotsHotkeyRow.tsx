import { BOTS_GLOBAL_HOTKEY } from "@/lib/shortcuts";
import { ShortcutKeys } from "../ui/ShortcutKeys";

/** System-wide show/hide bots. A fixed chord, listed so it can be found. */
export function BotsHotkeyRow() {
  return (
    <div className="flex items-center gap-3 px-4 py-2.5">
      <div className="min-w-0 flex-1">
        <div className="text-[13px] font-medium leading-snug">Show or hide bots</div>
        <div className="mt-0.5 text-[12px] leading-snug text-muted-foreground">
          Bots' floating faces, from any app.
        </div>
      </div>
      <div className="flex h-8 shrink-0 items-center px-1.5">
        <ShortcutKeys chords={[BOTS_GLOBAL_HOTKEY]} />
      </div>
    </div>
  );
}
