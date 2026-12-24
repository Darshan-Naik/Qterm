import { onUnsavedWork } from "@/lib/unsavedWork";
import { SetUnsavedWork } from "../../wailsjs/go/main/App";

/** Tell the app whether this window holds text not saved or sent. */
export function reportUnsavedWork(): void {
  // A window keeps its address across a reload, which loses what it held.
  const name = window.location.search || "main";
  const tell = (held: boolean) => void SetUnsavedWork(name, held).catch(() => undefined);
  tell(false);
  onUnsavedWork(tell);
  window.addEventListener("pagehide", () => tell(false));
}
