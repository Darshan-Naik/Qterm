import { useEffect, useMemo, useRef, useState } from "react";
import { Download, Eraser, Pin, PinOff, Play, Search, Square, SquareTerminal } from "lucide-react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { useAppExtensions } from "@/features/extensions";
import { fuzzyRank, type FuzzyKey } from "@/lib/fuzzy";
import { cn } from "@/lib/utils";
import { RuntimeLabel } from "./RuntimeLabel";
import { USER_SCRIPTS_EXTENSION, listUserScripts, runUserScript } from "./runScript";
import { CLEAN_KEY, INSTALL_KEY, groupScripts } from "./scripts";
import { useScriptRunner } from "./useScriptRunner";
import { useQueryWhen } from "@/queries/useQueryWhen";

type PaletteScriptItem = {
  key: string;
  name: string;
  label: string;
  detail?: string;
  source: "project" | "saved" | "install" | "clean";
  badge?: string;
  running: boolean;
  pinned: boolean;
  run: () => void;
  stop?: () => void;
  togglePin?: () => void;
};

const SCRIPT_KEYS: readonly FuzzyKey<PaletteScriptItem>[] = [
  { text: (item) => item.label },
  { text: (item) => item.detail, weight: 0.5 },
];

/** Keyboard-driven fuzzy-searchable palette for running project and saved scripts. */
export function RunScriptPaletteModal({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const runner = useScriptRunner(open);
  const { projectId, dir, data } = runner;
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const userScriptsOn = useAppExtensions().some((e) => e.id === USER_SCRIPTS_EXTENSION && e.enabled);

  const userScriptsQuery = useQueryWhen(["user-scripts"], {
    fetcher: listUserScripts,
    enabled: open && userScriptsOn,
    staleTime: 5_000,
    persist: false,
  });

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setActiveIndex(0);
    if (userScriptsOn) void userScriptsQuery.refetch();
    const frame = window.requestAnimationFrame(() => inputRef.current?.focus());
    return () => window.cancelAnimationFrame(frame);
  }, [open, dir, userScriptsOn]);

  const items = useMemo<PaletteScriptItem[]>(() => {
    const { commands, running, pinned, recent } = runner;
    const close = () => onOpenChange(false);
    const list: PaletteScriptItem[] = [];

    for (const group of groupScripts([...commands.keys()], { running, pinned, recent })) {
      for (const name of group.names) {
        list.push({
          key: `project:${name}`,
          name,
          label: name,
          detail: commands.get(name),
          source: "project",
          badge: group.id === "all" ? undefined : group.label,
          running: running.has(name),
          pinned: pinned.includes(name),
          run: () => {
            void runner.run(name);
            close();
          },
          stop: running.has(name) ? () => void runner.stop(name) : undefined,
          togglePin: () => runner.togglePin(name),
        });
      }
    }

    for (const [source, key, action] of [
      ["install", INSTALL_KEY, data?.install],
      ["clean", CLEAN_KEY, data?.clean],
    ] as const) {
      if (!action) continue;
      list.push({
        key: `action:${source}`,
        name: action.label,
        label: action.label,
        detail: action.command,
        source,
        badge: running.has(key) ? "Running" : undefined,
        running: running.has(key),
        pinned: false,
        run: () => {
          void runner.runAction(key, action);
          close();
        },
        stop: running.has(key) ? () => void runner.stop(key) : undefined,
      });
    }

    if (userScriptsOn) {
      for (const script of userScriptsQuery.data ?? []) {
        list.push({
          key: `saved:${script.name}\0${script.command}`,
          name: script.name,
          label: script.name,
          detail: script.command,
          source: "saved",
          badge: "Saved",
          running: false,
          pinned: false,
          run: () => {
            void runUserScript(script);
            close();
          },
        });
      }
    }

    return list;
  }, [
    data,
    userScriptsOn,
    userScriptsQuery.data,
    runner.running,
    runner.pinned,
    runner.recent,
    projectId,
    dir,
    onOpenChange,
  ]);

  const filtered = useMemo(
    () => fuzzyRank(query, items, { keys: SCRIPT_KEYS }),
    [items, query],
  );

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    if (activeIndex >= filtered.length && filtered.length > 0) {
      setActiveIndex(filtered.length - 1);
    }
  }, [activeIndex, filtered.length]);

  useEffect(() => {
    if (!open) return;
    const el = listRef.current?.querySelector(`[data-script-index="${activeIndex}"]`);
    if (el instanceof HTMLElement) {
      el.scrollIntoView({ block: "nearest" });
    }
  }, [activeIndex, open]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (filtered.length > 0) {
        setActiveIndex((cur) => (cur + 1) % filtered.length);
      }
      return;
    }
    if (e.key === "ArrowUp") {
      e.preventDefault();
      if (filtered.length > 0) {
        setActiveIndex((cur) => (cur - 1 + filtered.length) % filtered.length);
      }
      return;
    }
    if (e.key === "Enter") {
      e.preventDefault();
      filtered[activeIndex]?.run();
    }
  };

  const loading = runner.loading && items.length === 0;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        position="top"
        size="md"
        showClose={false}
        className="flex flex-col overflow-hidden rounded-lg p-0 shadow-xl"
        aria-describedby={undefined}
      >
        <DialogTitle className="sr-only">Run script</DialogTitle>
        <div className="flex shrink-0 items-center gap-2 pl-3.5 pr-3">
          <Search className="size-4 shrink-0 text-muted-foreground" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={
              !projectId
                ? "Open a project to run scripts"
                : loading
                  ? "Loading scripts…"
                  : "Search scripts"
            }
            className="h-11 min-w-0 flex-1 bg-transparent text-[13px] outline-none placeholder:text-muted-foreground"
            autoFocus
          />
          {data?.runtime ? <RuntimeLabel runtime={data.runtime} /> : null}
          {data?.badge ? (
            <span className="shrink-0 rounded border border-border/60 px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
              {data.badge}
            </span>
          ) : null}
          {filtered.length > 0 ? (
            <span className="shrink-0 text-[11px] tabular-nums text-muted-foreground/70">
              {filtered.length}
            </span>
          ) : null}
        </div>

        <div className="mx-3 h-px shrink-0 bg-secondary" />

        <div ref={listRef} className="min-h-0 max-h-[50vh] flex-1 overflow-y-auto p-1.5">
          {!projectId ? (
            <div className="px-3 py-6 text-center text-[12.5px] text-muted-foreground">
              Open a project to run scripts
            </div>
          ) : loading ? (
            <div className="px-3 py-6 text-center text-[12.5px] text-muted-foreground">
              Loading scripts…
            </div>
          ) : items.length === 0 ? (
            <div className="px-3 py-6 text-center text-[12.5px] text-muted-foreground">
              No scripts in this project
            </div>
          ) : filtered.length === 0 ? (
            <div className="px-3 py-6 text-center text-[12.5px] text-muted-foreground">
              No matching scripts
            </div>
          ) : (
            filtered.map((item, index) => {
              const active = index === activeIndex;
              return (
                <div
                  key={item.key}
                  data-script-index={index}
                  onMouseEnter={() => setActiveIndex(index)}
                  className={cn(
                    "group flex items-center gap-2 rounded-md px-2.5 py-1.5 text-[13px] transition-colors",
                    active ? "bg-accent text-accent-foreground" : "text-foreground/90",
                  )}
                >
                  <button
                    type="button"
                    onClick={item.run}
                    className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 text-left"
                    title={item.running ? "Show its terminal" : "Run script"}
                  >
                    <span className="flex size-3.5 shrink-0 items-center justify-center">
                      {item.running ? (
                        <span
                          aria-hidden
                          className="size-1.5 rounded-full bg-[var(--color-status-running,theme(colors.emerald.400))]"
                        />
                      ) : item.source === "saved" ? (
                        <SquareTerminal className="size-3.5 text-muted-foreground" />
                      ) : item.source === "install" ? (
                        <Download className="size-3 text-muted-foreground" />
                      ) : item.source === "clean" ? (
                        <Eraser className="size-3 text-muted-foreground" />
                      ) : (
                        <Play className="size-3 text-muted-foreground" />
                      )}
                    </span>
                    <span className="flex min-w-0 flex-1 flex-col leading-tight">
                      <span className="truncate font-medium tracking-tight">{item.label}</span>
                      {item.detail ? (
                        <span className="truncate font-mono text-[10.5px] text-muted-foreground">
                          {item.detail}
                        </span>
                      ) : null}
                    </span>
                    {item.badge ? (
                      <span className="shrink-0 text-[10px] uppercase tracking-wider text-muted-foreground/75">
                        {item.badge}
                      </span>
                    ) : null}
                  </button>

                  {item.stop ? (
                    <button
                      type="button"
                      aria-label={`Stop ${item.label}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        item.stop?.();
                      }}
                      className="inline-flex size-6 shrink-0 cursor-pointer items-center justify-center rounded text-muted-foreground transition-colors hover:bg-destructive/15 hover:text-destructive"
                    >
                      <Square className="size-3" />
                    </button>
                  ) : null}

                  {item.togglePin ? (
                    <button
                      type="button"
                      aria-label={item.pinned ? `Unpin ${item.label}` : `Pin ${item.label}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        item.togglePin?.();
                      }}
                      className={cn(
                        "inline-flex size-6 shrink-0 cursor-pointer items-center justify-center rounded text-muted-foreground transition-opacity hover:bg-background/60 hover:text-foreground",
                        item.pinned || active ? "opacity-100" : "opacity-0 group-hover:opacity-100",
                      )}
                    >
                      {item.pinned ? <PinOff className="size-3" /> : <Pin className="size-3" />}
                    </button>
                  ) : null}
                </div>
              );
            })
          )}
        </div>

        <div className="flex shrink-0 items-center justify-between border-t border-border/50 px-3 py-1.5 text-[10.5px] text-muted-foreground">
          <span>↑↓ navigate · ↵ run · esc close</span>
          {projectId && dir ? <span className="truncate pl-4 font-mono opacity-75">{dir.split("/").pop()}</span> : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}
