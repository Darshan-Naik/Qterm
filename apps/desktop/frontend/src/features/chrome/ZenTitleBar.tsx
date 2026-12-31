import { useEffect, useState } from "react";
import { Minimize2 } from "lucide-react";
import { useShortcutLabel } from "@/hooks/useShortcutLabel";
import { cn } from "@/lib/utils";
import { handleTitlebarDoubleClick } from "@/lib/window";
import { setZenMode } from "@/store/ui";
import { ContextBreadcrumb } from "./ContextBreadcrumb";
import { useWorkspacePlace } from "./useWorkspacePlace";

/** How near the top the pointer comes before the way out shows. */
const REVEAL_PX = 56;

/** The drag region and where the window is, while zen mode hides the rest. */
export function ZenTitleBar() {
  const place = useWorkspacePlace();
  const shortcut = useShortcutLabel("toggleZenMode");
  const [nearTop, setNearTop] = useState(false);

  useEffect(() => {
    const onMove = (e: PointerEvent) => setNearTop(e.clientY <= REVEAL_PX);
    const onLeave = () => setNearTop(false);
    window.addEventListener("pointermove", onMove, { passive: true });
    document.documentElement.addEventListener("pointerleave", onLeave);
    return () => {
      window.removeEventListener("pointermove", onMove);
      document.documentElement.removeEventListener("pointerleave", onLeave);
    };
  }, []);

  return (
    <header
      className="relative flex h-full items-center bg-background pr-2 transition-[padding] duration-200 ease-out titlebar-drag"
      style={{ paddingLeft: "var(--traffic-inset)" }}
      onDoubleClick={handleTitlebarDoubleClick}
    >
      <ContextBreadcrumb place={place} className="absolute left-1/2 max-w-[60%] -translate-x-1/2" />
      <button
        type="button"
        aria-label="Exit zen mode"
        title={`Exit zen mode (${shortcut})`}
        onClick={() => setZenMode(false)}
        className={cn(
          "ml-auto inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-md px-2 text-xs text-muted-foreground transition-opacity titlebar-no-drag hover:bg-hover hover:text-foreground focus-visible:pointer-events-auto focus-visible:opacity-100",
          !nearTop && "pointer-events-none opacity-0"
        )}
      >
        <Minimize2 className="size-3.5" />
        Exit zen
      </button>
    </header>
  );
}
