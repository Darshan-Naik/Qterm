import { useUI } from "@/store/ui";
import { BrowserPanel } from "./BrowserPanel";

/** Docked browser column: own surface with URL / tabs / Go / reload inside. */
export function BrowserSurface() {
  const browserPanel = useUI((s) => s.browserPanel);
  if (!browserPanel) return null;

  return (
    <div
      className="flex h-full w-[min(360px,38vw)] shrink-0 flex-col overflow-hidden border-l border-border/60"
      data-browser-surface=""
      aria-label="Browser"
    >
      <BrowserPanel embedded />
    </div>
  );
}
