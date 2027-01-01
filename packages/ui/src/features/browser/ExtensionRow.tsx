import { RotateCw, Settings2, SquareArrowOutUpRight, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { IconButton } from "@/components/ui/icon-button";
import { Switch } from "@/components/ui/switch";
import { confirm } from "@/lib/confirm";
import { cn } from "@/lib/utils";
import { errorText } from "./address";
import {
  openBrowserExtensionPage,
  refreshBrowserExtensions,
  reloadBrowserExtension,
  removeBrowserExtension,
  setBrowserExtensionEnabled,
  type BrowserExtension,
} from "./browserExtrasApi";
import { ExtensionIcon } from "./ExtensionIcon";
import { UnsupportedNote } from "./UnsupportedNote";

type ExtensionRowProps = {
  ext: BrowserExtension;
  onChanged: () => void;
};

/** An installed browser extension: on or off, its pages, reload and remove. */
export function ExtensionRow({ ext, onChanged }: ExtensionRowProps) {
  const run = async (what: () => Promise<unknown>, failed: string) => {
    try {
      await what();
      await refreshBrowserExtensions();
      onChanged();
    } catch (e) {
      toast.error(errorText(e, failed));
    }
  };
  const openPage = (kind: "popup" | "options") =>
    void openBrowserExtensionPage(ext.key, kind).catch((e) => toast.error(errorText(e, `Couldn't open ${ext.name}`)));
  const reload = () =>
    void run(async () => {
      const next = await reloadBrowserExtension(ext.key);
      if (next?.error) toast.error(`${next.name} didn't start`, { description: next.error });
      else toast.success(`Reloaded ${ext.name}`);
    }, "Couldn't reload extension");
  const remove = async () => {
    const sure = await confirm({
      title: `Remove ${ext.name}?`,
      description: "Its data in this browser goes with it.",
      confirmLabel: "Remove",
      destructive: true,
    });
    if (sure) void run(() => removeBrowserExtension(ext.key), "Couldn't remove extension");
  };
  const about = ext.source === "unpacked" ? ext.path : ext.description;

  return (
    <li className="flex items-center gap-3 rounded-lg border border-border/60 bg-card/40 px-3 py-2">
      <ExtensionIcon src={ext.icon} />
      <div className={cn("min-w-0 flex-1", !ext.enabled && "opacity-60")}>
        <div className="flex items-center gap-1.5">
          <span className="truncate text-sm font-medium">{ext.name}</span>
          <span className="shrink-0 text-meta text-muted-foreground">{ext.version}</span>
          <span className="shrink-0 rounded-md bg-muted px-1.5 py-px text-micro text-muted-foreground">
            {ext.sourceLabel}
          </span>
        </div>
        {ext.error ? (
          <div className="truncate text-xs text-destructive" title={ext.error}>
            {ext.error}
          </div>
        ) : (
          <>
            <div className="truncate text-xs text-muted-foreground" title={about}>
              {about}
            </div>
            <UnsupportedNote features={ext.unsupported} />
          </>
        )}
      </div>
      <div className="flex shrink-0 items-center gap-0.5">
        {ext.popupUrl && ext.loaded ? (
          <IconButton label="Open popup" onClick={() => openPage("popup")}>
            <SquareArrowOutUpRight />
          </IconButton>
        ) : null}
        {ext.optionsUrl && ext.loaded ? (
          <IconButton label="Options" onClick={() => openPage("options")}>
            <Settings2 />
          </IconButton>
        ) : null}
        <IconButton label="Reload" disabled={!ext.enabled} onClick={reload}>
          <RotateCw />
        </IconButton>
        <IconButton label="Remove" tone="danger" onClick={() => void remove()}>
          <Trash2 />
        </IconButton>
        <Switch
          className="ml-1.5"
          checked={ext.enabled}
          onCheckedChange={(on) =>
            void run(() => setBrowserExtensionEnabled(ext.key, on), "Couldn't update extension")
          }
          aria-label={`${ext.enabled ? "Turn off" : "Turn on"} ${ext.name}`}
        />
      </div>
    </li>
  );
}
