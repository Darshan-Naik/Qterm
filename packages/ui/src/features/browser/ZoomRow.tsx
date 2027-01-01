import { ZoomIn, ZoomOut } from "lucide-react";
import { toast } from "sonner";
import { BrowserSetZoom } from "../../../wailsjs/go/main/App";
import { IconButton } from "@/components/ui/icon-button";
import { cn } from "@/lib/utils";
import { errorText } from "./address";

const STEPS = [0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3];

function step(current: number, dir: 1 | -1): number {
  if (dir > 0) return STEPS.find((z) => z > current + 0.001) ?? current;
  return STEPS.findLast((z) => z < current - 0.001) ?? current;
}

/** A page's zoom, in the browser's menu. The menu stays open for it. */
export function ZoomRow({ tabId, zoom, disabled }: { tabId?: string; zoom: number; disabled: boolean }) {
  const set = (z: number) => {
    if (tabId) void BrowserSetZoom(tabId, z).catch((e) => toast.error(errorText(e, "Couldn't zoom")));
  };
  return (
    <div className={cn("flex h-7 items-center gap-1 px-2 text-sm", disabled && "opacity-45")}>
      <ZoomIn className="size-3.5" />
      <span className="ml-1 flex-1">Zoom</span>
      <IconButton label="Zoom out" disabled={disabled} onClick={() => set(step(zoom, -1))}>
        <ZoomOut />
      </IconButton>
      <button
        type="button"
        title="Back to 100%"
        disabled={disabled}
        className="h-6 w-11 rounded-md text-center text-xs tabular-nums hover:bg-hover focus-ring"
        onClick={() => set(1)}
      >
        {Math.round(zoom * 100)}%
      </button>
      <IconButton label="Zoom in" disabled={disabled} onClick={() => set(step(zoom, 1))}>
        <ZoomIn />
      </IconButton>
    </div>
  );
}
