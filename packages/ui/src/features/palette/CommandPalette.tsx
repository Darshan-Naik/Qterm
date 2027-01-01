import { Fragment, useCallback, useMemo, useState } from "react";
import { AnimatePresence } from "motion/react";
import { toast } from "sonner";
import { PaletteEmpty, PaletteSectionLabel, PaletteShell, type PaletteHint } from "@/components/palette";
import { GitWorktreePicker } from "@/features/git";
import { errorMessage } from "@/lib/errorMessage";
import { fuzzySearch, type FuzzyHit } from "@/lib/fuzzy";
import { uiStore, useUI } from "@/store/ui";
import { CommandRow } from "./CommandRow";
import { COMMAND_KEYS, type PaletteCommand, type WorktreePickTarget } from "./paletteTypes";
import { usePaletteCommands } from "./usePaletteCommands";

export type { PaletteCommand } from "./paletteTypes";

const COMMAND_HINTS: readonly PaletteHint[] = [
  { keys: "↑↓", label: "Navigate" },
  { keys: "↵", label: "Run" },
  { keys: "Esc", label: "Close" },
];

function CommandPaletteDialog({
  onPickWorktree,
}: {
  onPickWorktree: (target: WorktreePickTarget) => void;
}) {
  const [q, setQ] = useState("");
  const commands = usePaletteCommands(onPickWorktree);
  const visible = useMemo(() => commands.filter((c) => c.available !== false), [commands]);
  const isFiltered = q.trim().length > 0;

  // Unfiltered commands group under quiet headings; typing ranks across every group.
  const hits: FuzzyHit<PaletteCommand>[] = useMemo(() => {
    if (!isFiltered) {
      const pinned = visible.filter((c) => c.pinned);
      const unpinned = visible.filter((c) => !c.pinned);
      return [...pinned, ...unpinned].map((item) => ({ item, score: 0, indexes: [] }));
    }
    return fuzzySearch(q, visible, { keys: COMMAND_KEYS });
  }, [visible, q, isFiltered]);

  const sections = useMemo(() => {
    if (isFiltered) return null;
    const grouped: { label: string; rows: { hit: FuzzyHit<PaletteCommand>; index: number }[] }[] = [];
    const byLabel = new Map<string, { hit: FuzzyHit<PaletteCommand>; index: number }[]>();
    hits.forEach((hit, index) => {
      const label = hit.item.pinned ? "Pinned" : hit.item.group;
      let bucket = byLabel.get(label);
      if (!bucket) {
        bucket = [];
        byLabel.set(label, bucket);
        grouped.push({ label, rows: bucket });
      }
      bucket.push({ hit, index });
    });
    return grouped;
  }, [hits, isFiltered]);

  const runCommand = (cmd: PaletteCommand | undefined) => {
    if (!cmd) return;
    uiStore.set({ paletteOpen: false });
    queueMicrotask(() => {
      void Promise.resolve(cmd.run()).catch((err) => {
        toast.error(errorMessage(err, "Command failed"));
      });
    });
  };

  return (
    <PaletteShell
      open
      size="lg"
      onOpenChange={(v) =>
        uiStore.set({
          paletteOpen: v,
          ...(v ? { quickOpen: false, projectPickerOpen: false } : {}),
        })
      }
      label="Command palette"
      query={q}
      onQueryChange={setQ}
      placeholder="Type a command: settings, theme, zen mode, new session"
      status={hits.length}
      itemCount={hits.length}
      hints={COMMAND_HINTS}
      onSubmit={(index) => runCommand(hits[index]?.item)}
    >
      {({ activeIndex, setActiveIndex, optionId }) =>
        hits.length === 0 ? (
          <PaletteEmpty>No matching commands</PaletteEmpty>
        ) : sections ? (
          sections.map((section) => (
            <Fragment key={section.label}>
              <PaletteSectionLabel>{section.label}</PaletteSectionLabel>
              {section.rows.map(({ hit, index }) => (
                <CommandRow
                  key={hit.item.id}
                  id={optionId(index)}
                  command={hit.item}
                  index={index}
                  active={index === activeIndex}
                  showGroup={false}
                  onHover={setActiveIndex}
                  onRun={() => runCommand(hit.item)}
                />
              ))}
            </Fragment>
          ))
        ) : (
          hits.map((hit, index) => (
            <CommandRow
              key={hit.item.id}
              id={optionId(index)}
              command={hit.item}
              labelIndexes={hit.indexes[0]}
              index={index}
              active={index === activeIndex}
              showGroup
              onHover={setActiveIndex}
              onRun={() => runCommand(hit.item)}
            />
          ))
        )
      }
    </PaletteShell>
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
      <AnimatePresence>
        {open ? <CommandPaletteDialog onPickWorktree={handlePickWorktree} /> : null}
      </AnimatePresence>
      <AnimatePresence>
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
      </AnimatePresence>
    </>
  );
}
