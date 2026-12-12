import { useEffect, useState } from "react";
import { toast } from "sonner";
import {
  AppWindow,
  Check,
  Copy,
  ExternalLink,
  MoreHorizontal,
  PanelRightOpen,
  Plus,
  RefreshCcw,
  Search,
  Smartphone,
  X,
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
import { captureTabSnapshot } from "./snapshot";
import type { BrowserDevice, BrowserTab } from "./types";

const ZOOM_STEPS = [0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3];

let devicesCache: BrowserDevice[] = [];

type BrowserMenuProps = {
  tab: BrowserTab | null;
  undocked: boolean;
  onNewTab: () => void;
  onFind: () => void;
  onCloseBrowser: () => void;
};

function stepZoom(current: number, dir: 1 | -1): number {
  if (dir > 0) return ZOOM_STEPS.find((z) => z > current + 0.001) ?? current;
  return [...ZOOM_STEPS].reverse().find((z) => z < current - 0.001) ?? current;
}

/** Everything a page can do that doesn't need a button of its own. */
export function BrowserMenu({
  tab,
  undocked,
  onNewTab,
  onFind,
  onCloseBrowser,
}: BrowserMenuProps) {
  const [devices, setDevices] = useState<BrowserDevice[]>(devicesCache);
  useEffect(() => {
    if (devicesCache.length) return;
    void BrowserDevices().then((list) => {
      devicesCache = ((list as BrowserDevice[] | null) ?? []).slice();
      setDevices(devicesCache);
    });
  }, []);

  const blank = !tab || tab.url === "about:blank";
  const live = !!tab && tab.inApp && !tab.poppedOut && !blank;
  const web = !!tab && /^https?:/i.test(tab.url);
  const zoom = tab?.zoom || 1;

  const setZoom = (z: number) => {
    if (!tab) return;
    BrowserSetZoom(tab.id, z).catch((e) => toast.error(errorText(e, "Couldn't zoom")));
  };
  const setDevice = (id: string) => {
    if (!tab) return;
    BrowserSetDevice(tab.id, id).catch((e) => toast.error(errorText(e, "Couldn't change the device")));
  };

  return (
    <DropdownMenu>
      <WithTooltip label="More browser actions">
        <DropdownMenuTrigger asChild>
          <Button
            type="button"
            size="icon"
            variant="ghost"
            className="size-7 shrink-0 text-muted-foreground"
            aria-label="More browser actions"
            onPointerDown={() => {
              if (live && tab) void captureTabSnapshot(tab.id, { force: true });
            }}
          >
            <MoreHorizontal className="size-3.5" />
          </Button>
        </DropdownMenuTrigger>
      </WithTooltip>
      <DropdownMenuContent align="end" className="w-60">
        <DropdownMenuItem onSelect={onNewTab}>
          <Plus className="size-3.5 opacity-70" />
          New tab
        </DropdownMenuItem>
        {tab?.poppedOut ? (
          <DropdownMenuItem onSelect={() => dockTab(tab.id)}>
            <PanelRightOpen className="size-3.5 opacity-70" />
            Bring back to panel
          </DropdownMenuItem>
        ) : (
          <DropdownMenuItem disabled={!tab} onSelect={() => tab && popOutTab(tab.id)}>
            <AppWindow className="size-3.5 opacity-70" />
            Open in new window
          </DropdownMenuItem>
        )}
        <DropdownMenuItem
          disabled={!web}
          onSelect={() => {
            if (!tab) return;
            BrowserOpenExternal(tab.url).catch((e) => toast.error(errorText(e, "Couldn't open")));
          }}
        >
          <ExternalLink className="size-3.5 opacity-70" />
          Open in default browser
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem disabled={!live} onSelect={onFind}>
          <Search className="size-3.5 opacity-70" />
          Find in page
        </DropdownMenuItem>
        <DropdownMenuItem
          disabled={!web}
          onSelect={() => {
            if (!tab) return;
            void navigator.clipboard.writeText(tab.url).then(
              () => toast.success("Address copied"),
              () => toast.error("Couldn't copy the address")
            );
          }}
        >
          <Copy className="size-3.5 opacity-70" />
          Copy address
        </DropdownMenuItem>
        <div
          className={
            live
              ? "flex items-center gap-1 px-2 py-1 text-[12px]"
              : "pointer-events-none flex items-center gap-1 px-2 py-1 text-[12px] opacity-45"
          }
        >
          <span className="flex-1 text-muted-foreground">Zoom</span>
          <Button
            size="icon"
            variant="ghost"
            className="size-6"
            aria-label="Zoom out"
            disabled={!live}
            onClick={() => setZoom(stepZoom(zoom, -1))}
          >
            <ZoomOut className="size-3.5" />
          </Button>
          <button
            type="button"
            disabled={!live}
            className="w-10 cursor-pointer text-center tabular-nums"
            onClick={() => setZoom(1)}
          >
            {Math.round(zoom * 100)}%
          </button>
          <Button
            size="icon"
            variant="ghost"
            className="size-6"
            aria-label="Zoom in"
            disabled={!live}
            onClick={() => setZoom(stepZoom(zoom, 1))}
          >
            <ZoomIn className="size-3.5" />
          </Button>
        </div>
        <DropdownMenuSub>
          <DropdownMenuSubTrigger disabled={!live}>
            <Smartphone className="size-3.5 opacity-70" />
            <span className="flex-1">Screen size</span>
            {tab?.device ? (
              <span className="text-[10.5px] tabular-nums text-muted-foreground">
                {tab.device.width}×{tab.device.height}
              </span>
            ) : null}
          </DropdownMenuSubTrigger>
          <DropdownMenuSubContent className="w-52">
            <DropdownMenuItem onSelect={() => setDevice("desktop")}>
              <Check className={tab?.device ? "size-3.5 opacity-0" : "size-3.5"} />
              Whole tab
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            {devices.map((d) => (
              <DropdownMenuItem key={d.id} onSelect={() => setDevice(d.id)}>
                <Check className={tab?.device?.id === d.id ? "size-3.5" : "size-3.5 opacity-0"} />
                <span className="flex-1">{d.label}</span>
                <span className="text-[10.5px] tabular-nums text-muted-foreground">
                  {d.width}×{d.height}
                </span>
              </DropdownMenuItem>
            ))}
          </DropdownMenuSubContent>
        </DropdownMenuSub>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          disabled={!live}
          onSelect={() => tab && runTabCommand(tab.id, "hard-reload")}
        >
          <RefreshCcw className="size-3.5 opacity-70" />
          Reload without cache
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={onCloseBrowser}>
          <X className="size-3.5 opacity-70" />
          {undocked ? "Dock browser" : "Close browser"}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
