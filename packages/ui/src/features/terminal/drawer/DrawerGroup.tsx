import { useRef, type CSSProperties, type ReactNode } from "react";
import { DropIndicator } from "@/features/panes/DropIndicator";
import { onStripKeyDown, useTabStrip } from "@/features/panes/useTabStrip";
import type { SessionInfo, SplitLeaf } from "@/store/ui";
import { leafTabs } from "@/store/ui";
import { TerminalView } from "../TerminalView";
import { DrawerTab } from "./DrawerTab";
import type { TabDrag } from "./useTabDrag";

/** One group of the bottom panel: its tabs, and the terminal in front. */
export function DrawerGroup({
  pane,
  scope,
  terminals,
  focused,
  color,
  renamingId,
  onRename,
  drag,
  style,
  children,
}: {
  pane: SplitLeaf;
  scope: string;
  terminals: ReadonlyMap<string, SessionInfo>;
  /** It has the keyboard. */
  focused: boolean;
  color?: string;
  renamingId: string | null;
  onRename: (id: string | null) => void;
  drag: TabDrag;
  style: CSSProperties;
  /** The end of its strip. */
  children?: ReactNode;
}) {
  const tabs = leafTabs(pane);
  const stripRef = useRef<HTMLDivElement>(null);
  useTabStrip(stripRef, tabs.join(" "), pane.sessionId);
  const { drop } = drag;
  return (
    <div data-terminal-group={pane.id} className="absolute flex flex-col overflow-hidden bg-panel" style={style}>
      <div
        data-terminal-strip=""
        className="flex h-[35px] narrow:h-10 shrink-0 select-none items-stretch bg-rail shadow-[inset_0_-1px_0_var(--border)]"
      >
        <div
          ref={stripRef}
          role="tablist"
          aria-label="Terminals"
          onKeyDown={onStripKeyDown}
          className="flex min-w-0 flex-1 items-stretch overflow-x-auto [scrollbar-width:none]"
        >
          {tabs.map((id, index) => {
            const terminal = terminals.get(id);
            if (!terminal) return null;
            const front = id === pane.sessionId;
            return (
              <DrawerTab
                key={id}
                terminal={terminal}
                paneId={pane.id}
                scope={scope}
                index={index}
                count={tabs.length}
                front={front}
                lit={front && focused}
                color={color ?? (front && focused ? "var(--primary)" : undefined)}
                renaming={renamingId === id}
                onRename={(on) => onRename(on ? id : null)}
                dropPlace={drop?.kind === "tab" && drop.id === id ? drop.place : undefined}
                onDragStart={drag.onDragStart}
              />
            );
          })}
        </div>
        {children}
      </div>
      <div data-terminal-body="" className="relative min-h-0 flex-1 overflow-hidden">
        <TerminalView key={pane.sessionId} sessionId={pane.sessionId} paneId={pane.id} />
        {drop?.kind === "group" && drop.paneId === pane.id ? (
          <DropIndicator edge={drop.edge} dragged={drop.dragged} target={pane.sessionId} />
        ) : null}
      </div>
    </div>
  );
}
