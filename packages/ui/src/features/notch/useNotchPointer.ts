import { useEffect } from "react";
import { EventsOn } from "../../../wailsjs/runtime/runtime";

type Pointer = { x: number; y: number; on: boolean };

/**
 * Marks the button under the pointer with `data-lit`. A web view whose window
 * doesn't have the keyboard gets no hover from the system, and this one almost
 * never has it, so Go says where the pointer is instead.
 */
export function useNotchPointer() {
  useEffect(() => {
    let lit: Element | null = null;
    const light = (next: Element | null) => {
      if (next === lit) return;
      lit?.removeAttribute("data-lit");
      next?.setAttribute("data-lit", "");
      lit = next;
    };
    const off = EventsOn("notch:pointer", (p: Pointer) => {
      light(p.on ? (document.elementFromPoint(p.x, p.y)?.closest("button:not(:disabled)") ?? null) : null);
    });
    return () => {
      light(null);
      off?.();
    };
  }, []);
}
