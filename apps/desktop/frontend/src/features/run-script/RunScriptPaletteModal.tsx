import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "qortex-query-react";
import { Download, Eraser, Pin, PinOff, Play, Search, Square, SquareTerminal } from "lucide-react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { useAppExtensions } from "@/features/extensions";
import { selectActiveProjectId } from "@/lib/activeProject";
import { fuzzyRank, type FuzzyKey } from "@/lib/fuzzy";
import { cn } from "@/lib/utils";
import { useUI } from "@/store/ui";
import { FsReadAbsolute } from "../../../wailsjs/go/main/App";
import {
  USER_SCRIPTS_EXTENSION,
  listUserScripts,
  runProjectScript,
  runUserScript,
  stopScript,
} from "./runScript";
import { toggleScriptPin, usePinnedScripts, useScriptTerminals } from "./scriptPrefs";
import { RuntimeLabel } from "./RuntimeLabel";
import { CLEAN_KEY, INSTALL_KEY, groupScripts } from "./scripts";
import { useBusyTerminals, useProjectScripts } from "./useProjectScripts";

const EMPTY_IDS: string[] = [];
const TASKFILE_NAMES = ["Taskfile.yml", "Taskfile.yaml", "taskfile.yml", "taskfile.yaml"];

type PaletteScriptItem = {
  key: string;
  name: string;
  label: string;
  detail?: string;
  source: "project" | "taskfile" | "saved" | "install" | "clean";
  badge?: string;
  running: boolean;
  pinned: boolean;
  terminalId?: string;
  run: () => void;
  stop?: () => void;
  togglePin?: () => void;
};

const SCRIPT_KEYS: readonly FuzzyKey<PaletteScriptItem>[] = [
  { text: (item) => item.label },
  { text: (item) => item.detail, weight: 0.5 },
];

/** Extract top-level task names under `tasks:` in a Taskfile YAML. */
function parseTaskfileTargets(text: string): string[] {
  const lines = text.split("\n");
  const targets: string[] = [];
  const seen = new Set<string>();
  let inTasks = false;
  let taskIndent: number | null = null;

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;

    const indent = rawLine.length - rawLine.trimStart().length;
    if (!inTasks) {
      if (indent === 0 && /^tasks\s*:\s*(#.*)?$/.test(trimmed)) {
        inTasks = true;
        taskIndent = null;
      }
      continue;
    }

    if (indent === 0) {
      inTasks = false;
      continue;
    }

    if (taskIndent === null) {
      taskIndent = indent;
    }
    if (indent !== taskIndent) continue;

    const match = /^([a-zA-Z0-9_.:-]+)\s*:/.exec(trimmed);
    if (!match) continue;
    const name = match[1];
    if (!seen.has(name)) {
      seen.add(name);
      targets.push(name);
    }
  }
  return targets;
}

async function loadTaskfileScripts(dir: string): Promise<string[]> {
  const root = dir.replace(/\/+$/, "");
  if (!root) return [];
  for (const file of TASKFILE_NAMES) {
    const res = await FsReadAbsolute(`${root}/${file}`).catch(() => null);
    if (res?.kind === "text" && res.content) {
      return parseTaskfileTargets(res.content);
    }
  }
  return [];
}

/** Keyboard-driven fuzzy-searchable palette for running project, Taskfile, and saved scripts. */
export function RunScriptPaletteModal({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const projectId = useUI(selectActiveProjectId);
  const dir = useUI((s) => {
    const session = s.sessions.find((x) => x.id === s.focusedSessionId);
    if (session && session.projectId === projectId && session.cwd) return session.cwd;
    return s.projects.find((p) => p.id === projectId)?.path || "";
  });

  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const userScriptsOn = useAppExtensions().some((e) => e.id === USER_SCRIPTS_EXTENSION && e.enabled);
  const { data, isLoading } = useProjectScripts(projectId ?? "", dir, open);
  const busy = useBusyTerminals(open).data ?? EMPTY_IDS;

  const taskfileQuery = useQuery(["taskfile-scripts", dir], {
    fetcher: () => loadTaskfileScripts(dir),
    enabled: open && !!dir,
    staleTime: 5_000,
    persist: false,
  });

  const userScriptsQuery = useQuery(["user-scripts"], {
    fetcher: listUserScripts,
    enabled: open && userScriptsOn,
    staleTime: 5_000,
    persist: false,
  });

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setActiveIndex(0);
    if (dir) void taskfileQuery.refetch();
    if (userScriptsOn) void userScriptsQuery.refetch();
    const frame = window.requestAnimationFrame(() => inputRef.current?.focus());
    return () => window.cancelAnimationFrame(frame);
  }, [open, dir, userScriptsOn]);

  const pinned = usePinnedScripts(dir);
  const terminals = useScriptTerminals(dir);

  const runningNames = useMemo(() => {
    const out = new Set<string>();
    const ids = new Set(busy);
    for (const [name, id] of Object.entries(terminals ?? {})) {
      if (ids.has(id)) out.add(name);
    }
    return out;
  }, [busy, terminals]);

  const items = useMemo<PaletteScriptItem[]>(() => {
    const close = () => onOpenChange(false);
    const list: PaletteScriptItem[] = [];
    const seenProjectNames = new Set<string>();

    const commandOf = new Map((data?.scripts ?? []).map((s) => [s.name, s.command]));
    const projectScripts = [...commandOf.keys()];
    const taskTargets = (taskfileQuery.data ?? []).filter((t) => !projectScripts.includes(t));
    const combinedNames = [...projectScripts, ...taskTargets];
    const taskSet = new Set(taskTargets);

    const groups = groupScripts(combinedNames, runningNames, pinned);
    for (const group of groups) {
      for (const name of group.names) {
        seenProjectNames.add(name);
        const isTaskfile = taskSet.has(name);
        const command = isTaskfile ? `task ${name}` : (commandOf.get(name) ?? "");
        const running = runningNames.has(name);
        const isPinned = pinned.includes(name);
        const terminalId = terminals?.[name];

        list.push({
          key: `${isTaskfile ? "task" : "proj"}:${name}`,
          name,
          label: name,
          detail: command,
          source: isTaskfile ? "taskfile" : "project",
          badge:
            group.id === "running"
              ? "Running"
              : group.id === "pinned"
                ? "Pinned"
                : isTaskfile
                  ? "Taskfile"
                  : undefined,
          running,
          pinned: isPinned,
          terminalId,
          run: () => {
            if (!projectId || !command) return;
            void runProjectScript({ projectId, dir, name, command, running });
            close();
          },
          stop:
            running && terminalId
              ? () => {
                  void stopScript(terminalId);
                }
              : undefined,
          togglePin: dir ? () => toggleScriptPin(dir, name) : undefined,
        });
      }
    }

    for (const [source, key, action] of [
      ["install", INSTALL_KEY, data?.install],
      ["clean", CLEAN_KEY, data?.clean],
    ] as const) {
      if (!action) continue;
      const running = runningNames.has(key);
      const terminalId = terminals?.[key];
      list.push({
        key: `action:${source}`,
        name: action.label,
        label: action.label,
        detail: action.command,
        source,
        badge: running ? "Running" : undefined,
        running,
        pinned: false,
        terminalId,
        run: () => {
          if (!projectId) return;
          void runProjectScript({ projectId, dir, name: action.label, command: action.command, running, key });
          close();
        },
        stop: running && terminalId ? () => void stopScript(terminalId) : undefined,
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
    taskfileQuery.data,
    userScriptsOn,
    userScriptsQuery.data,
    runningNames,
    pinned,
    terminals,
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

  const badge = data?.badge || ((taskfileQuery.data?.length ?? 0) > 0 ? "task" : null);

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

  const loading = isLoading && !data && items.length === 0;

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
                  : "Search scripts — press Enter to run"
            }
            className="h-11 min-w-0 flex-1 bg-transparent text-[13px] outline-none placeholder:text-muted-foreground"
            autoFocus
          />
          {data?.runtime ? <RuntimeLabel runtime={data.runtime} /> : null}
          {badge ? (
            <span className="shrink-0 rounded border border-border/60 px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
              {badge}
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
              Open a project to run scripts.
            </div>
          ) : loading ? (
            <div className="px-3 py-6 text-center text-[12.5px] text-muted-foreground">
              Loading scripts…
            </div>
          ) : items.length === 0 ? (
            <div className="px-3 py-6 text-center text-[12.5px] text-muted-foreground">
              No runnable scripts found in this project.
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
                    title={item.running ? "Already running — focus terminal" : "Run script"}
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
