import { useEffect, useState } from "react";
import { toast } from "sonner";
import {
  AppWindow,
  Check,
  Copy,
  ExternalLink,
  MoreHorizontal,
  PanelRightOpen,
  RefreshCcw,
  Search,
  Smartphone,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import {
  BrowserDevices,
  BrowserOpenExternal,
  BrowserSetDevice,
  BrowserSetZoom,
} from "../../../wailsjs/go/main/App";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { WithTooltip } from "@/components/ui/tooltip";
import { errorText } from "./address";
import { dockTab, popOutTab, runTabCommand } from "./actions";
import type { BrowserDevice, BrowserTab } from "./types";

const ZOOM_STEPS = [0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3];

let devicesCache: BrowserDevice[] = [];

type BrowserMenuProps = {
  tab: BrowserTab;
  onFind: () => void;
};

function stepZoom(current: number, dir: 1 | -1): number {
  if (dir > 0) return ZOOM_STEPS.find((z) => z > current + 0.001) ?? current;
  return [...ZOOM_STEPS].reverse().find((z) => z < current - 0.001) ?? current;
}

/** Everything a page can do that doesn't need a button of its own. */
export function BrowserMenu({ tab, onFind }: BrowserMenuProps) {
  const [devices, setDevices] = useState<BrowserDevice[]>(devicesCache);
  useEffect(() => {
    if (devicesCache.length) return;
    void BrowserDevices().then((list) => {
      devicesCache = ((list as BrowserDevice[] | null) ?? []).slice();
      setDevices(devicesCache);
    });
  }, []);

  const zoom = tab.zoom || 1;
  const setZoom = (z: number) => {
    BrowserSetZoom(tab.id, z).catch((e) => toast.error(errorText(e, "Couldn't zoom")));
  };
  const setDevice = (id: string) => {
    BrowserSetDevice(tab.id, id).catch((e) => toast.error(errorText(e, "Couldn't change the device")));
  };
  const web = /^https?:/i.test(tab.url);

  return (
    <DropdownMenu>
      <WithTooltip label="More">
        <DropdownMenuTrigger asChild>
          <Button type="button" size="icon" variant="ghost" className="size-7 shrink-0 text-muted-foreground" aria-label="More">
            <MoreHorizontal className="size-3.5" />
          </Button>
        </DropdownMenuTrigger>
      </WithTooltip>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuItem onSelect={onFind}>
          <Search className="size-3.5" />
          Find in page
        </DropdownMenuItem>
        <div className="flex items-center gap-1 px-2 py-1 text-[12px]">
          <span className="flex-1 text-muted-foreground">Zoom</span>
          <Button size="icon" variant="ghost" className="size-6" aria-label="Zoom out" onClick={() => setZoom(stepZoom(zoom, -1))}>
            <ZoomOut className="size-3.5" />
          </Button>
          <button type="button" className="w-10 text-center tabular-nums" onClick={() => setZoom(1)}>
            {Math.round(zoom * 100)}%
          </button>
          <Button size="icon" variant="ghost" className="size-6" aria-label="Zoom in" onClick={() => setZoom(stepZoom(zoom, 1))}>
            <ZoomIn className="size-3.5" />
          </Button>
        </div>
        <DropdownMenuSub>
          <DropdownMenuSubTrigger>
            <Smartphone className="size-3.5" />
            Device
          </DropdownMenuSubTrigger>
          <DropdownMenuSubContent className="w-48">
            <DropdownMenuItem onSelect={() => setDevice("desktop")}>
              <Check className={tab.device ? "size-3.5 opacity-0" : "size-3.5"} />
              Desktop
            </DropdownMenuItem>
            {devices.map((d) => (
              <DropdownMenuItem key={d.id} onSelect={() => setDevice(d.id)}>
                <Check className={tab.device?.id === d.id ? "size-3.5" : "size-3.5 opacity-0"} />
                <span className="flex-1">{d.label}</span>
                <span className="text-[10.5px] text-muted-foreground tabular-nums">
                  {d.width}×{d.height}
                </span>
              </DropdownMenuItem>
            ))}
          </DropdownMenuSubContent>
        </DropdownMenuSub>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onSelect={() => {
            void navigator.clipboard.writeText(tab.url).then(
              () => toast.success("Link copied"),
              () => toast.error("Couldn't copy the link")
            );
          }}
        >
          <Copy className="size-3.5" />
          Copy link
        </DropdownMenuItem>
        <DropdownMenuItem
          disabled={!web}
          onSelect={() => {
            BrowserOpenExternal(tab.url).catch((e) => toast.error(errorText(e, "Couldn't open")));
          }}
        >
          <ExternalLink className="size-3.5" />
          Open in system browser
        </DropdownMenuItem>
        {tab.poppedOut ? (
          <DropdownMenuItem onSelect={() => dockTab(tab.id)}>
            <PanelRightOpen className="size-3.5" />
            Bring back to panel
          </DropdownMenuItem>
        ) : (
          <DropdownMenuItem onSelect={() => popOutTab(tab.id)}>
            <AppWindow className="size-3.5" />
            Open in new window
          </DropdownMenuItem>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => runTabCommand(tab.id, "hard-reload")}>
          <RefreshCcw className="size-3.5" />
          Reload without cache
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
