import { inMacApp } from "@/engine/link";
import { applyUnsaved, onUnsavedWork } from "@/lib/unsavedWork";
import type { UnsavedAction, UnsavedFile } from "@/lib/unsavedFiles";
import { SetUnsavedWork, UnsavedApplied } from "../../wailsjs/go/main/App";
import { EventsOn } from "../../wailsjs/runtime/runtime";

type Order = { id: number; window: string; keys: string[]; action: UnsavedAction };

/** Tell the app what this window holds that isn't saved or sent, and save or drop it when told to. */
export function reportUnsavedWork(): void {
  // A window keeps its address across a reload, which loses what it held.
  const name = inMacApp() ? window.location.search || "main" : "browser";
  const tell = (held: boolean, files: UnsavedFile[]) => void SetUnsavedWork(name, held, files).catch(() => undefined);
  tell(false, []);
  onUnsavedWork(tell);
  window.addEventListener("pagehide", () => tell(false, []));
  EventsOn("unsaved:apply", (raw: unknown) => {
    const order = (Array.isArray(raw) ? raw[0] : raw) as Order;
    if (order?.window !== name) return;
    void applyUnsaved(order.keys, order.action)
      .catch(() => order.keys)
      .then((left) => UnsavedApplied(order.id, left));
  });
}
