import { ArrowLeft, ArrowRight, MousePointerClick, RotateCw, X } from "lucide-react";
import { IconButton } from "@/components/ui/icon-button";
import { BrowserAddressBar } from "./BrowserAddressBar";
import { BrowserMenu } from "./BrowserMenu";
import { runTabCommand } from "./actions";
import { StoreExtensionButton } from "./StoreExtensionButton";
import { storeExtensionId } from "./webStore";
import type { BrowserTab } from "./types";

type BrowserToolbarProps = {
  tab: BrowserTab | null;
  shown?: boolean;
  annotating: boolean;
  inspecting: boolean;
  undocked: boolean;
  onSubmit: (input: string) => void;
  onNewTab: () => void;
  onFind: () => void;
  onAnnotate: () => void;
  onInspect: () => void;
  onCloseBrowser: () => void;
};

/** Back, forward, reload or stop, the address, annotate and the menu. */
export function BrowserToolbar({
  tab,
  shown = true,
  annotating,
  inspecting,
  undocked,
  onSubmit,
  onNewTab,
  onFind,
  onAnnotate,
  onInspect,
  onCloseBrowser,
}: BrowserToolbarProps) {
  const blank = !tab || tab.url === "about:blank";
  const live = !!tab && tab.inApp && !tab.poppedOut && !blank;
  const back = live && tab.canGoBack;
  const forward = live && tab.canGoForward;
  const storeId = storeExtensionId(tab?.url);
  return (
    <div className="flex h-8 shrink-0 items-center gap-1 border-b border-border/60 bg-sidebar/40 px-2">
      <IconButton
        label="Back"
        disabled={!back}
        className={!back ? "hidden @[260px]/browser:inline-flex" : undefined}
        onClick={() => tab && runTabCommand(tab.id, "back")}
      >
        <ArrowLeft />
      </IconButton>
      <IconButton
        label="Forward"
        disabled={!forward}
        className={!forward ? "hidden @xs/browser:inline-flex" : "hidden @[240px]/browser:inline-flex"}
        onClick={() => tab && runTabCommand(tab.id, "forward")}
      >
        <ArrowRight />
      </IconButton>
      <IconButton
        label={tab?.loading ? "Stop" : "Reload"}
        disabled={!live && !tab?.loading}
        onClick={() => tab && runTabCommand(tab.id, tab.loading ? "stop" : "reload")}
      >
        {tab?.loading ? <X /> : <RotateCw />}
      </IconButton>
      <BrowserAddressBar tabId={tab?.id} shown={shown} url={tab?.url ?? ""} onSubmit={onSubmit} />
      {live && storeId ? <StoreExtensionButton key={storeId} tabId={tab.id} extensionId={storeId} /> : null}
      <IconButton
        label={annotating ? "Stop annotating" : "Annotate for the agent"}
        aria-pressed={annotating}
        className={
          annotating
            ? "bg-primary/15 text-primary ring-1 ring-inset ring-primary/40 hover:bg-primary/20 hover:text-primary"
            : "hidden @[220px]/browser:inline-flex"
        }
        disabled={!live}
        onClick={onAnnotate}
      >
        <MousePointerClick />
      </IconButton>
      <BrowserMenu
        tab={tab}
        annotating={annotating}
        inspecting={inspecting}
        undocked={undocked}
        onNewTab={onNewTab}
        onFind={onFind}
        onAnnotate={onAnnotate}
        onInspect={onInspect}
        onCloseBrowser={onCloseBrowser}
      />
    </div>
  );
}
