import { X } from "lucide-react";
import { WithTooltip } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { ExtensionIcon } from "./ExtensionIcon";
import { panelKey } from "./panelTabs";
import { activateExtensionPanel, closeExtensionPanel, useExtensionPanelTabs } from "./runtimeStore";
import { useAppExtensions } from "./store";

/** Open extension panels as tabs in a pane tab bar, after its sessions and files. */
export function ExtensionPanelTabs({ hasPrecedingTabs }: { hasPrecedingTabs: boolean }) {
  const { tabs, active } = useExtensionPanelTabs();
  const extensions = useAppExtensions();
  if (tabs.length === 0) return null;
  return (
    <>
      {tabs.map((tab, index) => {
        const key = panelKey(tab);
        const isActive = key === active;
        const icon = extensions
          .find((e) => e.id === tab.extensionId)
          ?.contributes?.panels?.find((p) => p.id === tab.panelId)?.icon;
        return (
          <div
            key={key}
            data-file-tab={key}
            title={tab.title}
            className={cn(
              "group/tab relative flex h-full min-w-0 max-w-[216px] shrink-0 cursor-pointer items-center gap-2 overflow-hidden px-3.5 text-xs tracking-[-0.005em] shadow-[inset_-1px_0_0_var(--border)] transition-[background-color,color,opacity] duration-150 ease-out",
              (hasPrecedingTabs || index > 0) &&
                "-ml-px before:pointer-events-none before:absolute before:inset-y-0 before:left-0 before:w-px before:bg-border",
              isActive
                ? "bg-panel text-foreground"
                : "bg-transparent text-muted-foreground opacity-[0.62] hover:bg-accent/35 hover:text-foreground hover:opacity-95"
            )}
            onMouseDown={(e) => {
              if (e.button === 1) {
                e.preventDefault();
                closeExtensionPanel(key);
                return;
              }
              if (e.button === 0 && !(e.target as HTMLElement).closest("button")) activateExtensionPanel(key);
            }}
          >
            <span
              aria-hidden
              className="pointer-events-none absolute inset-x-0 top-0 h-[2px]"
              style={{ backgroundColor: isActive ? "var(--primary)" : "transparent" }}
            />
            <ExtensionIcon extensionId={tab.extensionId} icon={icon} className="size-3.5 opacity-70" />
            <span className="min-w-0 truncate">{tab.title}</span>
            <WithTooltip label="Close tab" side="bottom">
              <button
                type="button"
                aria-label={`Close ${tab.title}`}
                className="shrink-0 rounded p-0.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                onMouseDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  closeExtensionPanel(key);
                }}
              >
                <X className="size-3" />
              </button>
            </WithTooltip>
          </div>
        );
      })}
    </>
  );
}
