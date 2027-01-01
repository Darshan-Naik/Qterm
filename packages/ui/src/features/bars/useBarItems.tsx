import { useMemo } from "react";
import {
  ExtensionBarItem,
  ExtensionBoundary,
  ExtensionIcon,
  useExtensionBarItems,
  type ExtensionBarEntry,
} from "@/features/extensions";
import { useUI, type UIState } from "@/store/ui";
import type { BarItem } from "./barContext";
import type { BarArea } from "./barLayout";
import { APP_BAR_ITEMS, type AppBarItem } from "./barRegistry";

const ICON_CLASS = "size-3.5 text-muted-foreground";

// A string, so the selector's answer stays equal while nothing changes.
const idsWhere = (test: (item: AppBarItem, s: UIState) => boolean | undefined) => (s: UIState) =>
  APP_BAR_ITEMS.filter((item) => test(item, s))
    .map((item) => item.id)
    .join(" ");
const unavailableIds = idsWhere((item, s) => item.available && !item.available(s));
const switchedOffIds = idsWhere((item, s) => item.shown && !item.shown.read(s));

/**
 * Every movable item there is now, in its starting order: what app extensions
 * add comes first, so the app's own keep their places at the edge.
 */
export function useBarItems(): BarItem[] {
  const titleBar = useExtensionBarItems("titleBar");
  const bottomBar = useExtensionBarItems("bottomBar");
  const hidden = useUI((s) => s.barLayout?.hidden);
  const unavailable = useUI(unavailableIds);
  const switchedOff = useUI(switchedOffIds);

  return useMemo(() => {
    const isHidden = (id: string) => hidden?.includes(id) ?? false;
    const extensionItem = (entry: ExtensionBarEntry, area: BarArea): BarItem => ({
      id: entry.key,
      title: entry.item.title,
      icon: (
        <ExtensionBoundary extensionId={entry.extension.id} silent>
          <ExtensionIcon extensionId={entry.extension.id} icon={entry.item.icon} className={ICON_CLASS} />
        </ExtensionBoundary>
      ),
      area,
      node: (
        <ExtensionBoundary extensionId={entry.extension.id} silent>
          <ExtensionBarItem entry={entry} />
        </ExtensionBoundary>
      ),
      hidden: isHidden(entry.key),
      dormant: !entry.visible,
    });
    const away = new Set(unavailable.split(" "));
    const off = new Set(switchedOff.split(" "));
    return [
      ...titleBar.map((entry) => extensionItem(entry, "top-right")),
      ...bottomBar.map((entry) => extensionItem(entry, entry.item.align === "right" ? "bottom-right" : "bottom-left")),
      ...APP_BAR_ITEMS.filter((item) => !away.has(item.id)).map(
        ({ id, title, icon: Icon, component: Component, area = "top-right", shown }): BarItem => ({
          id,
          title,
          icon: <Icon className={ICON_CLASS} />,
          area,
          node: <Component />,
          hidden: shown ? off.has(id) : isHidden(id),
        })
      ),
    ];
  }, [titleBar, bottomBar, hidden, unavailable, switchedOff]);
}
