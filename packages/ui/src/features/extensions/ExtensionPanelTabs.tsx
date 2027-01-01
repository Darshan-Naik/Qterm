import { TabCloseButton } from "@/features/panes/TabCloseButton";
import { TabFrame } from "@/features/panes/TabFrame";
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
          <TabFrame
            key={key}
            data-file-tab={key}
            title={tab.title}
            front={isActive}
            lit
            first={!hasPrecedingTabs && index === 0}
            color={isActive ? "var(--primary)" : undefined}
            onSelect={() => activateExtensionPanel(key)}
            onMiddleClick={() => closeExtensionPanel(key)}
          >
            <ExtensionIcon extensionId={tab.extensionId} icon={icon} className="size-3.5 opacity-70" />
            <span className="min-w-0 flex-1 truncate">{tab.title}</span>
            <TabCloseButton onClose={() => closeExtensionPanel(key)} />
          </TabFrame>
        );
      })}
    </>
  );
}
