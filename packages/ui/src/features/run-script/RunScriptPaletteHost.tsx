import { useEffect, useState } from "react";
import { dismissExclusiveMenus } from "@/hooks/useExclusiveMenu";
import { CustomScriptDialog } from "./CustomScriptDialog";
import { RunScriptPaletteModal } from "./RunScriptPaletteModal";

/** Event that opens the script palette (the shortcut and the command palette fire it). */
export const OPEN_RUN_SCRIPT_EVENT = "qterm:open-run-script";

/** The script palette, and the dialog it shares with the bar button, which the user may hide. */
export function RunScriptPaletteHost() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const onOpen = () => {
      dismissExclusiveMenus();
      setOpen(true);
    };
    window.addEventListener(OPEN_RUN_SCRIPT_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_RUN_SCRIPT_EVENT, onOpen);
  }, []);
  return (
    <>
      <RunScriptPaletteModal open={open} onOpenChange={setOpen} />
      <CustomScriptDialog />
    </>
  );
}
