import { createContext, useContext, useEffect, useState } from "react";
import { toast } from "sonner";
import {
  AppWindow,
  Check,
  Copy,
  ExternalLink,
  LogIn,
  MoreHorizontal,
  Network,
  PanelRightOpen,
  Plus,
  Puzzle,
  RefreshCcw,
  RotateCw,
  Search,
  Settings,
  ShieldOff,
  SlidersHorizontal,
  Smartphone,
  Terminal,
  Trash2,
  Wrench,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import {
  BrowserClearSiteData,
  BrowserDevices,
  BrowserHasPermissions,
  BrowserOpenDevTools,
  BrowserOpenExternal,
  BrowserResetPermissions,
  BrowserSetDevice,
  BrowserSetZoom,
} from "../../../wailsjs/go/main/App";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { WithTooltip } from "@/components/ui/tooltip";
import { confirm } from "@/lib/confirm";
import { prompt } from "@/lib/prompt";
import { errorText } from "./address";
import { dockTab, popOutTab, runTabCommand } from "./actions";
import { openBrowserExtensionPage, useBrowserExtensions } from "./browserExtrasApi";
import { ExtensionsDialog } from "./ExtensionsDialog";
import { ImportBrowserDialog } from "./ImportBrowserDialog";
import { siteOrigin } from "./sitePermissions";
import { captureTabSnapshot } from "./snapshot";
import type { BrowserDevice, BrowserTab } from "./types";

const ZOOM_STEPS = [0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3];

let devicesCache: BrowserDevice[] = [];

export type BrowserInspectorTab = "network" | "console";

export type BrowserInspectorContextValue = {
  activeInspector: BrowserInspectorTab | null;
  onToggleInspector: (tab: BrowserInspectorTab) => void;
};

export const BrowserInspectorContext = createContext<BrowserInspectorContextValue | null>(null);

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
  const [menuOpen, setMenuOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [extensionsOpen, setExtensionsOpen] = useState(false);
  const extensions = useBrowserExtensions();
  const runningExtensions = extensions.filter((e) => e.enabled && e.loaded);
  const inspector = useContext(BrowserInspectorContext);

  useEffect(() => {
    if (devicesCache.length) return;
    let cancelled = false;
    void BrowserDevices()
      .then((list) => {
        devicesCache = ((list as BrowserDevice[] | null) ?? []).slice();
        if (!cancelled) setDevices(devicesCache);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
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
  const rotateDevice = () => {
    if (!tab?.device) return;
    setDevice(`${tab.device.height}x${tab.device.width}`);
  };
  const promptCustomSize = async () => {
    if (!tab) return;
    setMenuOpen(false);
    const val = await prompt({
      title: "Custom screen size",
      description: "Width and height in pixels (240 to 4000).",
      placeholder: "390x844",
      defaultValue: tab.device ? `${tab.device.width}x${tab.device.height}` : "390x844",
      confirmLabel: "Apply",
    });
    if (val && val.trim()) setDevice(val.trim());
  };
  const clearSiteData = async () => {
    if (!tab) return;
    setMenuOpen(false);
    const ok = await confirm({
      title: "Clear site data?",
      description: "Clears cookies and storage for this site and reloads the page.",
      confirmLabel: "Clear",
      destructive: true,
    });
    if (!ok) return;
    try {
      await BrowserClearSiteData(tab.id);
      runTabCommand(tab.id, "hard-reload");
      toast.success("Site data cleared");
    } catch (e) {
      toast.error(errorText(e, "Couldn't clear site data"));
    }
  };
  const origin = siteOrigin(tab?.url);
  const [hasPermissions, setHasPermissions] = useState(false);
  const checkPermissions = () => {
    if (!origin) return setHasPermissions(false);
    void BrowserHasPermissions(origin).then(setHasPermissions, () => setHasPermissions(false));
  };
  const resetSitePermissions = () => {
    setMenuOpen(false);
    void BrowserResetPermissions(origin).then(
      () => toast.success("Site permissions reset"),
      (e) => toast.error(errorText(e, "Couldn't reset site permissions"))
    );
  };

  return (
    <>
      <DropdownMenu
        open={menuOpen}
        onOpenChange={(open) => {
          if (open) checkPermissions();
          setMenuOpen(open);
        }}
      >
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
          <DropdownMenuItem
            onSelect={() => {
              setMenuOpen(false);
              setImportOpen(true);
            }}
          >
            <LogIn className="size-3.5 opacity-70" />
            Import from browser…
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
              <DropdownMenuSeparator />
              <DropdownMenuItem disabled={!tab?.device} onSelect={rotateDevice}>
                <RotateCw className="size-3.5 opacity-70" />
                Rotate
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => void promptCustomSize()}>
                <SlidersHorizontal className="size-3.5 opacity-70" />
                Custom size…
              </DropdownMenuItem>
            </DropdownMenuSubContent>
          </DropdownMenuSub>
          <DropdownMenuSeparator />
          {inspector ? (
            <>
              <DropdownMenuItem
                disabled={!live}
                onSelect={() => inspector.onToggleInspector("network")}
              >
                <Network className="size-3.5 opacity-70" />
                <span className="flex-1">Network requests</span>
                {inspector.activeInspector === "network" ? <Check className="size-3.5" /> : null}
              </DropdownMenuItem>
              <DropdownMenuItem
                disabled={!live}
                onSelect={() => inspector.onToggleInspector("console")}
              >
                <Terminal className="size-3.5 opacity-70" />
                <span className="flex-1">Console logs</span>
                {inspector.activeInspector === "console" ? <Check className="size-3.5" /> : null}
              </DropdownMenuItem>
            </>
          ) : null}
          <DropdownMenuItem
            disabled={!live}
            onSelect={() => {
              if (!tab) return;
              void BrowserOpenDevTools(tab.id).catch((e) =>
                toast.error(errorText(e, "Couldn't open developer tools"))
              );
            }}
          >
            <Wrench className="size-3.5 opacity-70" />
            Open developer tools
          </DropdownMenuItem>
          <DropdownMenuItem
            disabled={!live}
            onSelect={() => tab && runTabCommand(tab.id, "hard-reload")}
          >
            <RefreshCcw className="size-3.5 opacity-70" />
            Reload without cache
          </DropdownMenuItem>
          {live && hasPermissions ? (
            <DropdownMenuItem onSelect={resetSitePermissions}>
              <ShieldOff className="size-3.5 opacity-70" />
              Reset site permissions
            </DropdownMenuItem>
          ) : null}
          <DropdownMenuItem
            disabled={!live || !web}
            onSelect={() => void clearSiteData()}
          >
            <Trash2 className="size-3.5 opacity-70" />
            Clear site data
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <div className="flex items-center justify-between pr-1">
            <DropdownMenuLabel className="text-[11px] font-medium text-muted-foreground">
              Extensions
            </DropdownMenuLabel>
            <button
              type="button"
              aria-label="Manage extensions"
              title="Manage extensions"
              className="inline-flex size-6 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
              onClick={() => {
                setMenuOpen(false);
                setExtensionsOpen(true);
              }}
            >
              <Settings className="size-3.5" />
            </button>
          </div>
          {runningExtensions.length > 0 ? (
            <div className="flex flex-wrap gap-1 px-2 pb-1.5">
              {runningExtensions.map((ext) => {
                const targetKind = ext.popupUrl ? "popup" : ext.optionsUrl ? "options" : null;
                return (
                  <WithTooltip key={ext.key} label={ext.name}>
                    <button
                      type="button"
                      className="flex size-7 items-center justify-center rounded-md transition-colors hover:bg-accent"
                      onClick={() => {
                        setMenuOpen(false);
                        if (targetKind) {
                          void openBrowserExtensionPage(ext.key, targetKind).catch((e) =>
                            toast.error(errorText(e, `Couldn't open ${ext.name}`))
                          );
                        } else {
                          setExtensionsOpen(true);
                        }
                      }}
                    >
                      {ext.icon ? (
                        <img src={ext.icon} alt="" className="size-4 rounded-sm object-contain" />
                      ) : (
                        <Puzzle className="size-3.5 text-muted-foreground" />
                      )}
                    </button>
                  </WithTooltip>
                );
              })}
            </div>
          ) : null}
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={onCloseBrowser}>
            <X className="size-3.5 opacity-70" />
            {undocked ? "Dock browser" : "Close browser"}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <ImportBrowserDialog
        open={importOpen}
        onOpenChange={setImportOpen}
        onCookiesImported={() => {
          if (live && tab) runTabCommand(tab.id, "reload");
        }}
      />
      <ExtensionsDialog
        open={extensionsOpen}
        onOpenChange={setExtensionsOpen}
        onChanged={() => {
          if (live && tab) runTabCommand(tab.id, "reload");
        }}
      />
    </>
  );
}
