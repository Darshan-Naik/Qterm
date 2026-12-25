import { useCallback, useMemo, useState } from "react";
import { Command } from "cmdk";
import { Search } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Kbd } from "@/components/ui/kbd";
import { SearchCommand } from "@/components/ui/search-command";
import { GitWorktreePicker } from "@/features/git";
import { errorMessage } from "@/lib/errorMessage";
import { fuzzyRank } from "@/lib/fuzzy";
import { uiStore, useUI } from "@/store/ui";
import {
  COMMAND_KEYS,
  type PaletteCommand,
  type WorktreePickTarget,
} from "./paletteTypes";
import { usePaletteCommands } from "./usePaletteCommands";

export type { PaletteCommand } from "./paletteTypes";

function CommandPaletteDialog({
  onPickWorktree,
}: {
  onPickWorktree: (target: WorktreePickTarget) => void;
}) {
  const [q, setQ] = useState("");
  const commands = usePaletteCommands(onPickWorktree);

  const visible = useMemo(() => commands.filter((c) => c.available !== false), [commands]);

  const filtered = useMemo(() => {
    const query = q.trim();
    if (!query) {
      return [...visible].sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0));
    }
    return fuzzyRank(query, visible, { keys: COMMAND_KEYS });
  }, [visible, q]);

  const runCommand = (cmd: PaletteCommand) => {
    uiStore.set({ paletteOpen: false });
    queueMicrotask(() => {
      void Promise.resolve(cmd.run()).catch((err) => {
        toast.error(errorMessage(err, "Command failed"));
      });
    });
  };

  return (
    <Dialog
      open
      onOpenChange={(v) =>
        uiStore.set({
          paletteOpen: v,
          ...(v ? { quickOpen: false, projectPickerOpen: false } : {}),
        })
      }
    >
      <DialogContent
        position="top"
        size="lg"
        showClose={false}
        className="flex flex-col overflow-hidden rounded-lg p-0 shadow-xl"
        aria-describedby={undefined}
      >
        <DialogTitle className="sr-only">Command palette</DialogTitle>
        <SearchCommand
          className="flex min-h-0 max-h-full flex-col overflow-hidden bg-popover"
          label="Command palette"
        >
          <div className="flex shrink-0 items-center gap-2 pl-3.5 pr-3">
            <Search className="size-4 shrink-0 text-muted-foreground" />
            <Command.Input
              value={q}
              onValueChange={setQ}
              placeholder="Type a command"
              className="h-11 min-w-0 flex-1 bg-transparent text-[13px] outline-none placeholder:text-muted-foreground"
            />
            <span className="shrink-0 text-[11px] tabular-nums text-muted-foreground/70">
              {filtered.length}
            </span>
          </div>
          <div className="mx-3 h-px shrink-0 bg-secondary" />
          <Command.List className="min-h-0 max-h-[50vh] flex-1 overflow-auto p-1.5">
            {filtered.length === 0 ? (
              <div className="px-3 py-6 text-center text-[13px] text-muted-foreground">
                No matching commands
              </div>
            ) : (
              filtered.map((cmd) => {
                const Icon = cmd.icon;
                return (
                  <Command.Item
                    key={cmd.id}
                    value={cmd.id}
                    onSelect={() => runCommand(cmd)}
                    className="flex cursor-pointer items-center gap-2.5 rounded-md px-2.5 py-2 text-[13px] text-foreground/90 aria-selected:bg-accent aria-selected:text-accent-foreground"
                  >
                    <Icon className="size-3.5 shrink-0 text-muted-foreground" />
                    <span className="min-w-0 flex-1 truncate tracking-tight">{cmd.label}</span>
                    {cmd.detail ? (
                      <span className="max-w-[160px] shrink-0 truncate text-[11px] text-muted-foreground">
                        {cmd.detail}
                      </span>
                    ) : null}
                    <span className="shrink-0 text-[10px] uppercase tracking-wider text-muted-foreground/60">
                      {cmd.group}
                    </span>
                    {cmd.hotkey ? (
                      <Kbd className="h-4 shrink-0 px-1 text-[9px]">{cmd.hotkey}</Kbd>
                    ) : null}
                  </Command.Item>
                );
              })
            )}
          </Command.List>
        </SearchCommand>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Global command palette shell. Keeps zero active subscriptions to workspace
 * slices while closed, mounting the command builder only when opened.
 */
export function CommandPalette() {
  const open = useUI((s) => s.paletteOpen);
  const [worktreePick, setWorktreePick] = useState<WorktreePickTarget | null>(null);
  const handlePickWorktree = useCallback((target: WorktreePickTarget) => {
    setWorktreePick(target);
  }, []);

  return (
    <>
      {open ? <CommandPaletteDialog onPickWorktree={handlePickWorktree} /> : null}
      {worktreePick ? (
        <GitWorktreePicker
          open
          onOpenChange={(next) => {
            if (!next) setWorktreePick(null);
          }}
          projectId={worktreePick.id}
          path={worktreePick.path}
        />
      ) : null}
    </>
  );
}
