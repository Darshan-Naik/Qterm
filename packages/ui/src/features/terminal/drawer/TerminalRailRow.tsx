import { motion } from "motion/react";
import { Pencil, Trash2 } from "lucide-react";
import { IconButton } from "@/components/ui/icon-button";
import { follow } from "@/lib/motion";
import { selectDrawerTerminal } from "@/lib/terminalPanel";
import { cn } from "@/lib/utils";
import type { SessionInfo } from "@/store/ui";
import { deleteTerminal } from "./drawerCommands";
import { TerminalIcon } from "./TerminalIcon";
import { TerminalNameField } from "./TerminalNameField";

const ON_HOVER = "size-5 hidden group-focus-within/term:inline-flex group-hover/term:inline-flex [&_svg]:size-3 pointer-coarse:inline-flex";

/** One terminal in the list beside the bottom panel. */
export function TerminalRailRow({
  terminal,
  active,
  open,
  renaming,
  onRename,
}: {
  terminal: SessionInfo;
  active: boolean;
  /** It has a tab. */
  open: boolean;
  renaming: boolean;
  onRename: (on: boolean) => void;
}) {
  return (
    <li
      className={cn(
        "group/term relative flex h-7 shrink-0 items-center gap-1.5 rounded-md px-1.5 text-xs transition-colors",
        active ? "text-accent-foreground" : "hover:bg-hover hover:text-foreground",
        !active && (open ? "text-foreground/85" : "text-muted-foreground")
      )}
    >
      {active ? (
        <motion.span
          layoutId="terminal-drawer-rail-active"
          aria-hidden
          transition={follow}
          className="pointer-events-none absolute inset-0 rounded-md bg-accent"
        />
      ) : null}
      <TerminalIcon id={terminal.id} className="relative size-3.5 shrink-0 text-muted-foreground" />
      {renaming ? (
        <span className="relative flex min-w-0 flex-1">
          <TerminalNameField terminal={terminal} onDone={() => onRename(false)} />
        </span>
      ) : (
        <>
          <button
            type="button"
            onClick={() => selectDrawerTerminal(terminal.id)}
            onDoubleClick={() => onRename(true)}
            className="relative min-w-0 flex-1 truncate rounded text-left focus-ring"
            data-truncate-title={terminal.name}
          >
            {terminal.name}
          </button>
          <span className="relative flex shrink-0">
            <IconButton
              label="Rename"
              aria-label={`Rename ${terminal.name}`}
              className={ON_HOVER}
              onClick={() => onRename(true)}
            >
              <Pencil />
            </IconButton>
            <IconButton
              label="Delete terminal"
              aria-label={`Delete ${terminal.name}`}
              tone="danger"
              className={ON_HOVER}
              onClick={() => deleteTerminal(terminal.id)}
            >
              <Trash2 />
            </IconButton>
          </span>
        </>
      )}
    </li>
  );
}
