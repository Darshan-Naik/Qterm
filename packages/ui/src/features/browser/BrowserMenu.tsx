import { useRef, useState } from "react";
import { toast } from "sonner";
import {
  Activity,
  AppWindow,
  BrushCleaning,
  Copy,
  ExternalLink,
  KeyRound,
  LogIn,
  MoreHorizontal,
  MousePointerClick,
  PanelRightOpen,
  Plus,
  Puzzle,
  RefreshCcw,
  Search,
  ShieldOff,
  Trash2,
  Wrench,
  X,
} from "lucide-react";
import {
  BrowserClearAllData,
  BrowserClearSiteData,
  BrowserHasPermissions,
  BrowserOpenDevTools,
  BrowserOpenExternal,
  BrowserResetPermissions,
} from "../../../wailsjs/go/main/App";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { IconButton } from "@/components/ui/icon-button";
import { confirm } from "@/lib/confirm";
import { openSettings } from "@/store/ui";
import { errorText } from "./address";
import { dockTab, popOutTab, runTabCommand } from "./actions";
import { copyText } from "./copyText";
import { ExtensionButtons } from "./ExtensionButtons";
import { ExtensionsDialog } from "./ExtensionsDialog";
import { ImportBrowserDialog } from "./ImportBrowserDialog";
import { ScreenSizeMenu } from "./ScreenSizeMenu";
import { siteOrigin } from "./sitePermissions";
import { captureTabSnapshot } from "./snapshot";
import { ZoomRow } from "./ZoomRow";
import type { BrowserTab } from "./types";

type BrowserMenuProps = {
  tab: BrowserTab | null;
  annotating: boolean;
  inspecting: boolean;
  undocked: boolean;
  onNewTab: () => void;
  onFind: () => void;
  onAnnotate: () => void;
  onInspect: () => void;
  onCloseBrowser: () => void;
};

/** Everything a page can do that doesn't need a button of its own. */
export function BrowserMenu({
  tab,
  annotating,
  inspecting,
  undocked,
  onNewTab,
  onFind,
  onAnnotate,
  onInspect,
  onCloseBrowser,
}: BrowserMenuProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [extensionsOpen, setExtensionsOpen] = useState(false);
  const [hasPermissions, setHasPermissions] = useState(false);
  const [annotateInMenu, setAnnotateInMenu] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);

  const blank = !tab || tab.url === "about:blank";
  const live = !!tab && tab.inApp && !tab.poppedOut && !blank;
  const web = !!tab && /^https?:/i.test(tab.url);
  const origin = siteOrigin(tab?.url);

  const checkPermissions = () => {
    if (!origin) return setHasPermissions(false);
    void BrowserHasPermissions(origin).then(setHasPermissions, () => setHasPermissions(false));
  };
  const resetPermissions = () =>
    void BrowserResetPermissions(origin).then(
      () => toast.success("Site permissions reset"),
      (e) => toast.error(errorText(e, "Couldn't reset site permissions"))
    );
  const clearSiteData = async () => {
    if (!tab) return;
    const sure = await confirm({
      title: "Clear site data?",
      description: "Clears cookies and storage for this site and reloads the page.",
      confirmLabel: "Clear",
      destructive: true,
    });
    if (!sure) return;
    try {
      await BrowserClearSiteData(tab.id);
      runTabCommand(tab.id, "hard-reload");
      toast.success("Site data cleared");
    } catch (e) {
      toast.error(errorText(e, "Couldn't clear site data"));
    }
  };
  const clearAllData = async () => {
    const sure = await confirm({
      title: "Clear the data of all sites?",
      description: "Cookies, sign-ins, cache and history go. Saved passwords stay.",
      confirmLabel: "Clear all",
      destructive: true,
    });
    if (!sure) return;
    try {
      await BrowserClearAllData();
      reloadPage();
      toast.success("Browser data cleared");
    } catch (e) {
      toast.error(errorText(e, "Couldn't clear the browser's data"));
    }
  };
  const reloadPage = () => {
    if (live && tab) runTabCommand(tab.id, "reload");
  };

  return (
    <>
      <DropdownMenu
        open={menuOpen}
        onOpenChange={(open) => {
          if (open) {
            checkPermissions();
            const width = triggerRef.current?.closest("[data-browser-panel]")?.getBoundingClientRect().width ?? 999;
            setAnnotateInMenu(width < 220);
          }
          setMenuOpen(open);
        }}
      >
        <DropdownMenuTrigger asChild>
          <IconButton
            ref={triggerRef}
            label="More browser actions"
            onPointerDown={() => {
              if (live && tab) void captureTabSnapshot(tab.id, { force: true });
            }}
          >
            <MoreHorizontal />
          </IconButton>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-60">
          <DropdownMenuItem onSelect={onNewTab}>
            <Plus className="size-3.5" />
            New tab
          </DropdownMenuItem>
          {tab?.poppedOut ? (
            <DropdownMenuItem onSelect={() => dockTab(tab.id)}>
              <PanelRightOpen className="size-3.5" />
              Bring back to tab
            </DropdownMenuItem>
          ) : (
            <DropdownMenuItem disabled={!tab} onSelect={() => tab && popOutTab(tab.id)}>
              <AppWindow className="size-3.5" />
              Open in new window
            </DropdownMenuItem>
          )}
          {annotateInMenu ? (
            <DropdownMenuItem disabled={!live} onSelect={onAnnotate}>
              <MousePointerClick className="size-3.5" />
              {annotating ? "Stop annotating" : "Annotate for the agent"}
            </DropdownMenuItem>
          ) : null}
          <DropdownMenuItem
            disabled={!web}
            onSelect={() =>
              tab && void BrowserOpenExternal(tab.url).catch((e) => toast.error(errorText(e, "Couldn't open")))
            }
          >
            <ExternalLink className="size-3.5" />
            Open in default browser
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem disabled={!live} onSelect={onFind}>
            <Search className="size-3.5" />
            Find in page
          </DropdownMenuItem>
          <DropdownMenuItem disabled={!web} onSelect={() => tab && copyText(tab.url, "Address")}>
            <Copy className="size-3.5" />
            Copy address
          </DropdownMenuItem>
          <ZoomRow tabId={tab?.id} zoom={tab?.zoom || 1} disabled={!live} />
          <ScreenSizeMenu tab={tab} disabled={!live} />
          <DropdownMenuSeparator />
          <DropdownMenuItem disabled={!live && !inspecting} onSelect={onInspect}>
            <Activity className="size-3.5" />
            {inspecting ? "Hide network and console" : "Network and console"}
          </DropdownMenuItem>
          <DropdownMenuItem
            disabled={!live}
            onSelect={() =>
              tab &&
              void BrowserOpenDevTools(tab.id).catch((e) => toast.error(errorText(e, "Couldn't open developer tools")))
            }
          >
            <Wrench className="size-3.5" />
            Open developer tools
          </DropdownMenuItem>
          <DropdownMenuItem disabled={!live} onSelect={() => tab && runTabCommand(tab.id, "hard-reload")}>
            <RefreshCcw className="size-3.5" />
            Reload without cache
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => setImportOpen(true)}>
            <LogIn className="size-3.5" />
            Import from browser
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => openSettings("browser")}>
            <KeyRound className="size-3.5" />
            Saved passwords
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => setExtensionsOpen(true)}>
            <Puzzle className="size-3.5" />
            Extensions
          </DropdownMenuItem>
          <ExtensionButtons onUsed={() => setMenuOpen(false)} onManage={() => setExtensionsOpen(true)} />
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={onCloseBrowser}>
            <X className="size-3.5" />
            {undocked ? "Dock tab" : "Close tab"}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          {live && hasPermissions ? (
            <DropdownMenuItem onSelect={resetPermissions}>
              <ShieldOff className="size-3.5" />
              Reset site permissions
            </DropdownMenuItem>
          ) : null}
          <DropdownMenuItem tone="danger" disabled={!live || !web} onSelect={() => void clearSiteData()}>
            <Trash2 className="size-3.5" />
            Clear site data
          </DropdownMenuItem>
          <DropdownMenuItem tone="danger" onSelect={() => void clearAllData()}>
            <BrushCleaning className="size-3.5" />
            Clear data of all sites
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <ImportBrowserDialog open={importOpen} onOpenChange={setImportOpen} onCookiesImported={reloadPage} />
      <ExtensionsDialog open={extensionsOpen} onOpenChange={setExtensionsOpen} onChanged={reloadPage} />
    </>
  );
}
