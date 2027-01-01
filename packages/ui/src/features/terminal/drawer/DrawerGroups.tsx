import { useMemo, type ReactNode } from "react";
import { Splitter } from "@/features/panes/Splitter";
import { resizeDrawerSplit, saveDrawerLayouts } from "@/lib/terminalPanel";
import { cn } from "@/lib/utils";
import type { SplitNode } from "@/store/ui";
import { boxStyle, groupBoxes } from "./groupBoxes";

type Group = ReturnType<typeof groupBoxes>["groups"][number];

/** The panel's groups, each in its place, with the dividers between them. */
export function DrawerGroups({
  layout,
  scope,
  children,
}: {
  layout: SplitNode;
  scope: string;
  children: (group: Group) => ReactNode;
}) {
  const { groups, splits } = useMemo(() => {
    const boxes = groupBoxes(layout);
    // In an order of their own: a group that changes places isn't taken off the page for it.
    boxes.groups.sort((a, b) => (a.pane.id < b.pane.id ? -1 : 1));
    return boxes;
  }, [layout]);
  return (
    <div className="relative min-h-0 flex-1 overflow-hidden">
      {groups.map(children)}
      {splits.map(({ split, box }) => (
        <div
          key={split.id}
          className={cn("pointer-events-none absolute flex [&>[role=separator]]:pointer-events-auto", split.direction === "vertical" && "flex-col")}
          style={boxStyle(box)}
        >
          <div className="shrink-0" style={{ flexBasis: `${split.size * 100}%` }} />
          <Splitter
            direction={split.direction}
            onDrag={(delta) => resizeDrawerSplit(scope, split.id, delta)}
            onDragEnd={saveDrawerLayouts}
          />
        </div>
      ))}
    </div>
  );
}
