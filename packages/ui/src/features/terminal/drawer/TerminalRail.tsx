import type { SessionInfo } from "@/store/ui";
import { TerminalRailRow } from "./TerminalRailRow";

/** Every terminal of the project, those without a tab too. */
export function TerminalRail({
  terminals,
  activeId,
  openTabs,
  renamingId,
  onRename,
}: {
  terminals: SessionInfo[];
  activeId: string | null;
  openTabs: string[];
  renamingId: string | null;
  onRename: (id: string | null) => void;
}) {
  return (
    <aside aria-label="Terminals" className="flex h-full w-44 shrink-0 flex-col border-l border-border bg-sidebar/70">
      <div className="flex h-[35px] shrink-0 items-center border-b border-border bg-rail px-2.5 text-meta font-semibold uppercase tracking-[0.1em] text-muted-foreground">
        Terminals
      </div>
      {terminals.length === 0 ? (
        <div className="px-2 py-3 text-center text-meta text-muted-foreground">No terminals.</div>
      ) : (
        <ul className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto p-1">
          {terminals.map((terminal) => (
            <TerminalRailRow
              key={terminal.id}
              terminal={terminal}
              active={terminal.id === activeId}
              open={openTabs.includes(terminal.id)}
              renaming={terminal.id === renamingId}
              onRename={(on) => onRename(on ? terminal.id : null)}
            />
          ))}
        </ul>
      )}
    </aside>
  );
}
