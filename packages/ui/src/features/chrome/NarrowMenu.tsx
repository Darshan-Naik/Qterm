import { Command, Files, GitBranch, Search, Settings, SquareStack, SquareTerminal, type LucideIcon } from "lucide-react";
import { toast } from "sonner";
import { PopoverClose } from "@/components/ui/popover";
import { BarOverflowMenu, shownBarItems, useBars } from "@/features/bars";
import { resolveToolsProjectId, selectToolsSection } from "@/features/sidebar/toolsToggle";
import { errorMessage } from "@/lib/errorMessage";
import { resolveTerminalDrawerScope, toggleProjectTerminal } from "@/lib/terminalPanel";
import { workingSessionId } from "@/lib/workingSession";
import { openSettings, toggleSessionSearch, uiStore, useUI } from "@/store/ui";

/** Has a row of its own here, with its name. */
const NAMED = new Set(["terminal"]);

type Row = { label: string; icon: LucideIcon; disabled?: boolean; onPick: () => void };

/** What the title bar and the bottom bar hold where there is room for them, and the tools. */
export function NarrowMenu() {
  const bars = useBars();
  const inProject = useUI((s) => resolveToolsProjectId(s) !== null);
  const inSession = useUI((s) => !!workingSessionId(s));
  const items = (["top-left", "top-right", "bottom-left", "bottom-right"] as const)
    .flatMap((area) => shownBarItems(bars, area))
    .map((item) => item.id)
    .filter((id) => !NAMED.has(id));

  const rows: Row[] = [
    { label: "Changes", icon: GitBranch, disabled: !inProject, onPick: () => selectToolsSection("git") },
    { label: "Files", icon: Files, disabled: !inProject, onPick: () => selectToolsSection("files") },
    { label: "Session details", icon: SquareStack, disabled: !inSession, onPick: () => selectToolsSection("session") },
    {
      label: "Terminal",
      icon: SquareTerminal,
      onPick: () =>
        void toggleProjectTerminal(resolveTerminalDrawerScope(uiStore.get())).catch((e) =>
          toast.error(errorMessage(e, "Could not open a terminal"))
        ),
    },
    { label: "Search conversations", icon: Search, onPick: toggleSessionSearch },
    { label: "Commands", icon: Command, onPick: () => uiStore.set({ paletteOpen: true }) },
    { label: "Settings", icon: Settings, onPick: () => openSettings() },
  ];

  return (
    <BarOverflowMenu ids={items}>
      <div className="mb-1 w-full min-w-52 border-b border-border/60 pb-1">
        {rows.map(({ label, icon: Icon, disabled, onPick }) => (
          <PopoverClose asChild key={label}>
            <button
              type="button"
              disabled={disabled}
              onClick={onPick}
              className="focus-ring-inset flex h-10 w-full items-center gap-2.5 rounded-md px-2.5 text-left text-sm text-foreground transition-colors hover:bg-hover active:bg-hover disabled:opacity-45"
            >
              <Icon className="size-4 text-muted-foreground" />
              {label}
            </button>
          </PopoverClose>
        ))}
      </div>
    </BarOverflowMenu>
  );
}
