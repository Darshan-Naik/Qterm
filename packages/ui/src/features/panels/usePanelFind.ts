import { useEffect } from "react";
import { triggerAppFind } from "@/lib/findController";
import { EventsOn } from "../../../wailsjs/runtime/runtime";

/** ⌘F in a secondary window, from the page or from the window's own key binding. */
export function usePanelFind(panelKey: string) {
  useEffect(() => {
    const offFind = EventsOn("app:find", (target?: string) => {
      if (target && target !== panelKey) return;
      triggerAppFind();
    });
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "f") {
        e.preventDefault();
        e.stopPropagation();
        triggerAppFind();
      }
    };
    window.addEventListener("keydown", onKeyDown, { capture: true });
    return () => {
      offFind?.();
      window.removeEventListener("keydown", onKeyDown, { capture: true });
    };
  }, [panelKey]);
}
