import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { setExtensionEnabled } from "./actions";
import { ExtensionCover } from "./ExtensionCover";
import { kindOf, needsApproval, switchLabel, type ExtensionItem } from "./model";

type ExtensionCardProps = {
  item: ExtensionItem;
  busy: boolean;
  onOpen: (item: ExtensionItem) => void;
  onInstall: (item: ExtensionItem) => void;
};

/** The whole card opens its details; the footer's controls act on their own. */
export function ExtensionCard({ item, busy, onOpen, onInstall }: ExtensionCardProps) {
  const { installed, manifest } = item;
  const kind = kindOf(manifest);
  const status = installed
    ? installed.error
      ? { text: "Couldn't load", tone: "error" }
      : installed.enabled && needsApproval(installed)
        ? { text: "Needs approval", tone: "waiting" }
        : installed.enabled
          ? { text: switchLabel(installed), tone: installed.paused ? "off" : "on" }
          : { text: switchLabel(installed), tone: "off" }
    : null;

  return (
    <div className="group relative flex flex-col overflow-hidden rounded-xl border border-border/60 bg-card/40 transition-colors hover:border-border hover:bg-card/70">
      <ExtensionCover src={item.screenshots[0]} className="aspect-[16/10] border-b border-border/50" />
      <div className="flex flex-1 flex-col gap-1 px-3 pb-3 pt-2.5">
        <div className="flex min-w-0 items-baseline gap-1.5">
          <button
            type="button"
            onClick={() => onOpen(item)}
            className="truncate text-left text-[13px] font-medium text-foreground after:absolute after:inset-0 after:rounded-xl focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-ring"
          >
            {item.name}
          </button>
          {manifest?.version ? (
            <span className="shrink-0 text-[11px] text-muted-foreground">{manifest.version}</span>
          ) : null}
        </div>
        {manifest?.author ? (
          <span className="truncate text-[11px] text-muted-foreground/80">{manifest.author}</span>
        ) : null}
        {manifest?.description ? (
          <p className="line-clamp-2 text-[11.5px] leading-relaxed text-muted-foreground">{manifest.description}</p>
        ) : null}
        <div className="mt-auto flex items-center gap-2 pt-2">
          {kind ? (
            <span className="truncate rounded-full border border-border/60 px-2 py-0.5 text-[10.5px] text-muted-foreground">
              {kind}
            </span>
          ) : null}
          <div className="relative z-10 ml-auto flex shrink-0 items-center gap-2">
            {installed && status ? (
              <>
                <span
                  className={cn(
                    "text-[11px]",
                    status.tone === "error" && "text-[color:var(--color-status-error)]",
                    status.tone === "waiting" && "text-[color:var(--color-status-waiting)]",
                    status.tone === "on" && "text-muted-foreground",
                    status.tone === "off" && "text-muted-foreground/60",
                  )}
                >
                  {status.text}
                </span>
                {item.update ? (
                  <Button size="sm" disabled={busy} onClick={() => onInstall(item)}>
                    Update
                  </Button>
                ) : null}
                <Switch
                  checked={installed.enabled}
                  aria-label={`${item.name} on`}
                  onCheckedChange={(on) => setExtensionEnabled(installed, on)}
                />
              </>
            ) : (
              <Button size="sm" variant="outline" disabled={busy} onClick={() => onInstall(item)}>
                Install
              </Button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
