import { Fragment } from "react";
import { Check } from "lucide-react";
import {
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
} from "@/components/ui/context-menu";
import { useAppMenuEntries, type AppMenuLeaf } from "./useAppMenuEntries";

function Leaf({ item }: { item: AppMenuLeaf }) {
  const Icon = item.icon;
  return (
    <ContextMenuItem
      onSelect={(event) => {
        if (item.keepOpen) event.preventDefault();
        item.onSelect();
      }}
    >
      {Icon ? <Icon className="size-3.5 opacity-70" /> : null}
      <span className="flex-1">{item.label}</span>
      {item.checked ? <Check className="size-3.5 opacity-70" /> : null}
    </ContextMenuItem>
  );
}

/** The app menu as context-menu items (the sidebar's right-click). */
export function AppMenuContextItems() {
  const entries = useAppMenuEntries();
  return (
    <>
      {entries.map((entry) => {
        if (entry.kind === "separator") return <ContextMenuSeparator key={entry.id} />;
        if (entry.kind === "item") return <Leaf key={entry.id} item={entry} />;
        const Icon = entry.icon;
        return (
          <ContextMenuSub key={entry.id}>
            <ContextMenuSubTrigger>
              <Icon className="size-3.5 opacity-70" />
              {entry.label}
            </ContextMenuSubTrigger>
            <ContextMenuSubContent className="min-w-[10rem]">
              {entry.items.map((item) => (
                <Fragment key={item.id}>
                  {item.separatorBefore ? <ContextMenuSeparator /> : null}
                  <Leaf item={item} />
                </Fragment>
              ))}
            </ContextMenuSubContent>
          </ContextMenuSub>
        );
      })}
    </>
  );
}
