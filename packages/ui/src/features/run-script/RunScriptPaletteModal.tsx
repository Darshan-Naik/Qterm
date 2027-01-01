import { Fragment, useEffect, useMemo, useState } from "react";
import { Plus } from "lucide-react";
import { PaletteEmpty, PaletteSectionLabel, PaletteShell, type PaletteHint } from "@/components/palette";
import { IconButton } from "@/components/ui/icon-button";
import { useActiveExtensions } from "@/features/extensions";
import { fuzzySearch } from "@/lib/fuzzy";
import { useQueryWhen } from "@/queries/useQueryWhen";
import { RuntimeLabel } from "./RuntimeLabel";
import { ScriptGroupActions } from "./ScriptGroupActions";
import { ScriptPaletteRow } from "./ScriptPaletteRow";
import { USER_SCRIPTS_EXTENSION, listUserScripts, runUserScript } from "./runScript";
import { SCRIPT_KEYS, scriptItems, type ScriptItem } from "./scriptItems";
import { useScriptRunner } from "./useScriptRunner";

const HINTS: readonly PaletteHint[] = [
  { keys: "↑↓", label: "Navigate" },
  { keys: "↵", label: "Run" },
  { keys: "Esc", label: "Close" },
];

/** Every script of the project in front, found by typing and run with Enter. */
export function RunScriptPaletteModal({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const runner = useScriptRunner(open);
  const { projectId, data, scripts, running, pinned, recent } = runner;
  const [query, setQuery] = useState("");

  const userScriptsOn = useActiveExtensions().some((e) => e.id === USER_SCRIPTS_EXTENSION);
  const userScripts = useQueryWhen(["user-scripts"], {
    fetcher: listUserScripts,
    enabled: open && userScriptsOn,
    staleTime: 5_000,
    persist: false,
  });
  useEffect(() => {
    if (open && userScriptsOn) void userScripts.refetch();
  }, [open, userScriptsOn]);
  const saved = userScriptsOn ? userScripts.data : undefined;

  const items = useMemo(
    () => scriptItems({ scripts, running, pinned, recent, saved: saved ?? [], install: data?.install, clean: data?.clean }),
    [scripts, running, pinned, recent, saved, data]
  );
  const hits = useMemo(() => fuzzySearch(query, items, { keys: SCRIPT_KEYS }), [items, query]);
  const searching = query.trim() !== "";

  const leaveTo = (next: () => void) => () => {
    onOpenChange(false);
    next();
  };

  const run = (item: ScriptItem) => {
    onOpenChange(false);
    if (item.kind === "saved") void runUserScript({ name: item.name, command: item.detail });
    else if (item.kind === "project") void runner.run(item.name);
    else void runner.runAction(item.name, { label: item.label, command: item.detail });
  };

  return (
    <PaletteShell
      open={open}
      onOpenChange={onOpenChange}
      label="Run script"
      query={query}
      onQueryChange={setQuery}
      placeholder={projectId ? "Search scripts" : "Open a project to run scripts"}
      status={
        <>
          {data?.runtime ? <RuntimeLabel runtime={data.runtime} /> : null}
          {data?.badge ? (
            <span className="rounded border border-border/60 px-1.5 py-0.5 text-micro font-medium">{data.badge}</span>
          ) : null}
          {hits.length || null}
        </>
      }
      action={
        projectId ? (
          <IconButton label="Add script" onClick={leaveTo(() => runner.edit())}>
            <Plus />
          </IconButton>
        ) : null
      }
      itemCount={hits.length}
      onSubmit={(index) => run(hits[index].item)}
      hints={HINTS}
    >
      {({ activeIndex, setActiveIndex, optionId }) => {
        if (!projectId) return <PaletteEmpty>Open a project first</PaletteEmpty>;
        if (items.length === 0) {
          return <PaletteEmpty>{runner.loading ? "Loading scripts…" : "No scripts yet. Click + to add one."}</PaletteEmpty>;
        }
        if (hits.length === 0) return <PaletteEmpty>No matching scripts</PaletteEmpty>;
        return hits.map(({ item, indexes }, index) => {
          const { group, name } = item;
          const live = item.kind !== "saved" && running.has(name);
          const heading = !searching && item.section !== hits[index - 1]?.item.section;
          return (
            <Fragment key={item.key}>
              {heading ? (
                <PaletteSectionLabel className="flex items-center gap-1.5">
                  {item.section}
                  {group ? (
                    <ScriptGroupActions
                      group={group}
                      onRunAll={leaveTo(() => void runner.runAll(group.names))}
                      onStopAll={() => void runner.stopAll(group.names)}
                    />
                  ) : null}
                </PaletteSectionLabel>
              ) : null}
              <ScriptPaletteRow
                id={optionId(index)}
                index={index}
                item={item}
                indexes={indexes}
                active={index === activeIndex}
                running={live}
                showSection={searching && group?.id !== "all"}
                onHover={setActiveIndex}
                onRun={() => run(item)}
                pinned={pinned.includes(name)}
                onTogglePin={item.kind === "project" ? () => runner.togglePin(name) : undefined}
                onEdit={item.custom ? leaveTo(() => runner.edit(name)) : undefined}
                onDelete={item.custom ? leaveTo(() => void runner.remove(name)) : undefined}
                onStop={live ? () => void runner.stop(name) : undefined}
                onView={
                  !live && item.kind !== "saved" && runner.viewable.has(name)
                    ? leaveTo(() => void runner.view(name))
                    : undefined
                }
              />
            </Fragment>
          );
        });
      }}
    </PaletteShell>
  );
}
