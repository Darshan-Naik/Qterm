import { useState } from "react";
import { ChevronsRight, Columns2, Layers, Pencil, Plus, Trash2, X, XCircle } from "lucide-react";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
import { TabFrame } from "@/features/panes/TabFrame";
import { TabDropMark } from "@/features/panes/TabDropMark";
import { TabCloseButton } from "@/features/panes/TabCloseButton";
import {
  closeAllTerminalDrawerTabs,
  closeOtherTerminalDrawerTabs,
  closeTerminalDrawerTab,
  closeTerminalDrawerTabsToRight,
  moveTerminalDrawerTab,
  selectDrawerTerminal,
} from "@/lib/terminalPanel";
import { tabDropPlace } from "@/lib/sessionDrag";
import { viewportRect } from "@/lib/viewportRect";
import type { SessionInfo } from "@/store/ui";
import { deleteTerminal, newTerminalIn, splitTerminalIn } from "./drawerCommands";
import { TerminalIcon } from "./TerminalIcon";
import { TerminalNameField } from "./TerminalNameField";

const TERMINAL_TAB_MIME = "application/x-qterm-terminal-tab";

/** One open terminal in the bottom panel's strip. Closing its tab leaves it running, in the list. */
export function DrawerTab({
  terminal,
  scope,
  index,
  count,
  front,
  split,
  lit,
  color,
  renaming,
  onRename,
  dragged,
  onDrag,
}: {
  terminal: SessionInfo;
  scope: string;
  index: number;
  count: number;
  /** The one the panel shows. */
  front: boolean;
  /** The one beside it. */
  split: boolean;
  /** It has the keyboard. */
  lit: boolean;
  color?: string;
  renaming: boolean;
  onRename: (on: boolean) => void;
  /** The tab of this strip being dragged. */
  dragged: string | null;
  onDrag: (id: string | null) => void;
}) {
  const { id, name } = terminal;
  const close = () => closeTerminalDrawerTab(id);
  const [mark, setMark] = useState<"before" | "after" | null>(null);
  const takesDrop = !!dragged && dragged !== id;
  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>
        <TabFrame
          front={front || split}
          lit={lit}
          first={index === 0}
          color={color}
          accentId={front ? "terminal-drawer-tab" : undefined}
          data-truncate-title={name}
          data-terminal-tab={id}
          draggable={!renaming}
          onDragStart={(e) => {
            // Only its own strip takes it: this terminal lives in the panel.
            e.dataTransfer.setData(TERMINAL_TAB_MIME, id);
            e.dataTransfer.effectAllowed = "move";
            onDrag(id);
          }}
          onDragEnd={() => onDrag(null)}
          onDragOver={(e) => {
            if (!takesDrop) return;
            e.preventDefault();
            e.dataTransfer.dropEffect = "move";
            setMark(tabDropPlace(viewportRect(e.currentTarget), e.clientX));
          }}
          onDragLeave={() => setMark(null)}
          onDrop={(e) => {
            setMark(null);
            if (!takesDrop) return;
            e.preventDefault();
            moveTerminalDrawerTab(scope, dragged, id, tabDropPlace(viewportRect(e.currentTarget), e.clientX));
          }}
          onSelect={() => selectDrawerTerminal(id)}
          onEdit={() => onRename(true)}
          onMiddleClick={close}
        >
          {mark && takesDrop ? <TabDropMark place={mark} /> : null}
          <TerminalIcon id={id} className="size-3.5 shrink-0 text-muted-foreground" />
          {renaming ? (
            <TerminalNameField terminal={terminal} onDone={() => onRename(false)} />
          ) : (
            <span className="min-w-0 flex-1 truncate">{name}</span>
          )}
          <TabCloseButton label="Close terminal" onClose={close} />
        </TabFrame>
      </ContextMenuTrigger>
      <ContextMenuContent onCloseAutoFocus={(e) => e.preventDefault()}>
        <ContextMenuItem onClick={() => newTerminalIn(scope)}>
          <Plus className="size-3.5" />
          New terminal
        </ContextMenuItem>
        <ContextMenuItem onClick={() => splitTerminalIn(scope)}>
          <Columns2 className="size-3.5" />
          Split right
        </ContextMenuItem>
        <ContextMenuItem onClick={() => onRename(true)}>
          <Pencil className="size-3.5" />
          Rename
        </ContextMenuItem>
        <ContextMenuSeparator />
        <ContextMenuItem onClick={close}>
          <X className="size-3.5" />
          Close
        </ContextMenuItem>
        <ContextMenuItem disabled={count <= 1} onClick={() => closeOtherTerminalDrawerTabs(id)}>
          <XCircle className="size-3.5" />
          Close others
        </ContextMenuItem>
        <ContextMenuItem disabled={index >= count - 1} onClick={() => closeTerminalDrawerTabsToRight(id)}>
          <ChevronsRight className="size-3.5" />
          Close to the right
        </ContextMenuItem>
        <ContextMenuItem onClick={() => closeAllTerminalDrawerTabs(scope)}>
          <Layers className="size-3.5" />
          Close all
        </ContextMenuItem>
        <ContextMenuSeparator />
        <ContextMenuItem tone="danger" onClick={() => deleteTerminal(id)}>
          <Trash2 className="size-3.5" />
          Delete terminal
        </ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  );
}
