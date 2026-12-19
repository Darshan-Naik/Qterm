import { Fragment, useEffect, useMemo, useState } from "react";
import { useQuery } from "qortex-query-react";
import { Download, Eraser, Play, Search, Settings2, SquareTerminal } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { WithTooltip } from "@/components/ui/tooltip";
import { useAppExtensions } from "@/features/extensions";
import { useExclusiveMenu } from "@/hooks/useExclusiveMenu";
import { useMenuTooltipGate } from "@/hooks/useMenuTooltipGate";
import { useShortcutLabel } from "@/hooks/useShortcutLabel";
import { selectActiveProjectId } from "@/lib/activeProject";
import { cn } from "@/lib/utils";
import { openSettings, useUI } from "@/store/ui";
import { PackageManagerBadge } from "./PackageManagerBadge";
import { RunScriptPaletteModal } from "./RunScriptPaletteModal";
import { RuntimeLabel } from "./RuntimeLabel";
import { ScriptRow } from "./ScriptRow";
import {
  USER_SCRIPTS_EXTENSION,
  listUserScripts,
  runProjectScript,
  runUserScript,
  setPackageManager,
  stopScript,
} from "./runScript";
import { toggleScriptPin, usePinnedScripts, useScriptTerminals } from "./scriptPrefs";
import { CLEAN_KEY, INSTALL_KEY, groupScripts, matchesFilter, nextPackageManager, type Action } from "./scripts";
import { useBusyTerminals, useProjectScripts } from "./useProjectScripts";

const SEARCH_THRESHOLD = 5;
const EMPTY_IDS: string[] = [];

/** Event that opens this menu (the shortcut and the palette fire it). */
export const OPEN_RUN_SCRIPT_EVENT = "qterm:open-run-script";
const LEGACY_CHIP_KEY = `${USER_SCRIPTS_EXTENSION}:scripts`;

/** The active project's scripts, plus the user's own scripts. */
export function RunScriptButton() {
  const projectId = useUI(selectActiveProjectId);
  const dir = useUI((s) => {
    const session = s.sessions.find((x) => x.id === s.focusedSessionId);
    if (session && session.projectId === projectId && session.cwd) return session.cwd;
    return s.projects.find((p) => p.id === projectId)?.path || "";
  });
  const [open, setOpen] = useExclusiveMenu("titlebar-run-script");
  const [paletteOpen, setPaletteOpen] = useState(false);
  const { suppressTip, suppressTipAfterMenuClose, tipTriggerProps } = useMenuTooltipGate();
  const shortcut = useShortcutLabel("scriptRunner");
  const [filter, setFilter] = useState("");

  const userScriptsOn = useAppExtensions().some((e) => e.id === USER_SCRIPTS_EXTENSION && e.enabled);
  const scriptsQuery = useProjectScripts(projectId ?? "", dir, open);
  const { data, isLoading } = scriptsQuery;
  const busy = useBusyTerminals(open).data ?? EMPTY_IDS;
  const userScriptsQuery = useQuery(["user-scripts"], {
    fetcher: listUserScripts,
    enabled: userScriptsOn,
    staleTime: 5_000,
    persist: false,
  });
  useEffect(() => {
    if (open && userScriptsOn) void userScriptsQuery.refetch();
  }, [open, userScriptsOn]);
  const userScripts = userScriptsQuery.data;
  const pinned = usePinnedScripts(dir);
  const terminals = useScriptTerminals(dir);

  useEffect(() => {
    const onOpen = (e: Event) => {
      const detail = (e as CustomEvent<unknown>).detail;
      if (e.type === OPEN_RUN_SCRIPT_EVENT) {
        setOpen(false);
        setPaletteOpen(true);
      } else if (detail === LEGACY_CHIP_KEY) {
        setOpen(true);
      }
    };
    window.addEventListener(OPEN_RUN_SCRIPT_EVENT, onOpen);
    window.addEventListener("qterm:open-extension-chip", onOpen);
    return () => {
      window.removeEventListener(OPEN_RUN_SCRIPT_EVENT, onOpen);
      window.removeEventListener("qterm:open-extension-chip", onOpen);
    };
  }, [setOpen]);

  const scripts = useMemo(() => (data?.scripts ?? []).map((s) => s.name), [data]);
  const runningNames = useMemo(() => {
    const out = new Set<string>();
    const ids = new Set(busy);
    for (const [name, id] of Object.entries(terminals ?? {})) if (ids.has(id)) out.add(name);
    return out;
  }, [busy, terminals]);
  const groups = useMemo(
    () => groupScripts(scripts.filter((n) => matchesFilter(filter, n)), runningNames, pinned),
    [scripts, filter, runningNames, pinned]
  );
  const shownUserScripts = (userScripts ?? []).filter((s) => matchesFilter(filter, s.name));
  const disabled = !projectId;

  const run = (name: string) => {
    const command = data?.scripts?.find((s) => s.name === name)?.command;
    if (!projectId || !command) return;
    void runProjectScript({ projectId, dir, name, command, running: runningNames.has(name) });
  };

  const runAction = (key: string, action: Action) => {
    if (!projectId) return;
    void runProjectScript({ projectId, dir, name: action.label, command: action.command, running: runningNames.has(key), key });
  };

  const cyclePackageManager = async () => {
    if (!projectId || !data?.packageManager) return;
    await setPackageManager(projectId, nextPackageManager(data.packageManager, data.detectedPackageManager));
    void scriptsQuery.refetch();
  };

  const maintenance: [string, Action | undefined, React.ReactNode][] = [
    [INSTALL_KEY, data?.install ?? undefined, <Download className="size-3 text-muted-foreground" />],
    [CLEAN_KEY, data?.clean ?? undefined, <Eraser className="size-3 text-muted-foreground" />],
  ];
  const actionRows = filter
    ? []
    : maintenance.filter((m): m is [string, Action, React.ReactNode] => !!m[1]);

  let body: React.ReactNode;
  if (isLoading && !data) {
    body = <div className="px-2 py-1.5 text-xs text-muted-foreground">Loading…</div>;
  } else if (scripts.length === 0) {
    body =
      userScriptsOn && shownUserScripts.length > 0 ? null : (
        <div className="px-2 py-1.5 text-xs text-muted-foreground">No project scripts</div>
      );
  } else if (groups.length === 0) {
    body = <div className="px-2 py-1.5 text-xs text-muted-foreground">No scripts match</div>;
  } else {
    body = groups.map((group) => (
      <Fragment key={group.id}>
        <DropdownMenuLabel className="flex items-center gap-1.5 pt-1.5 text-[10.5px]">
          {group.label}
          <span className="tabular-nums text-muted-foreground/70">{group.names.length}</span>
        </DropdownMenuLabel>
        {group.names.map((name) => (
          <ScriptRow
            key={name}
            label={name}
            icon={<Play className="size-3 text-muted-foreground" />}
            running={runningNames.has(name)}
            pinned={pinned.includes(name)}
            onRun={() => run(name)}
            onTogglePin={() => toggleScriptPin(dir, name)}
            onStop={() => {
              const id = terminals?.[name];
              if (id) void stopScript(id);
            }}
          />
        ))}
      </Fragment>
    ));
  }

  return (
    <>
      <DropdownMenu
        modal={false}
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) {
            setFilter("");
            suppressTipAfterMenuClose();
          }
        }}
      >
      <WithTooltip label="Run script" shortcut={shortcut} disabled={open || suppressTip}>
        <DropdownMenuTrigger asChild disabled={disabled}>
          <Button
            size="icon"
            variant="ghost"
            aria-label="Run script"
            className={cn(
              "size-7 shrink-0 rounded-md titlebar-no-drag",
              open ? "bg-accent text-accent-foreground" : "text-foreground/80",
              runningNames.size > 0 && "text-[var(--color-status-running)]"
            )}
            {...tipTriggerProps}
          >
            <Play className="size-3.5" />
          </Button>
        </DropdownMenuTrigger>
      </WithTooltip>
      <DropdownMenuContent
        align="end"
        className="max-h-[80vh] w-64 overflow-y-auto"
        onCloseAutoFocus={(e) => e.preventDefault()}
      >
        <DropdownMenuLabel className="flex items-center justify-between text-[12px] font-medium text-foreground">
          <span>Run script</span>
          <span className="flex min-w-0 items-center gap-1.5">
            {data?.runtime ? <RuntimeLabel runtime={data.runtime} /> : null}
            {data?.packageManager ? (
              <PackageManagerBadge
                effective={data.packageManager}
                detected={data.detectedPackageManager}
                onCycle={() => void cyclePackageManager()}
              />
            ) : data?.badge ? (
              <span className="rounded border border-border/60 px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                {data.badge}
              </span>
            ) : null}
          </span>
        </DropdownMenuLabel>
        {scripts.length + (userScripts?.length ?? 0) > SEARCH_THRESHOLD ? (
          <div className="px-1 pb-1">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2 top-1/2 size-3 -translate-y-1/2 text-muted-foreground" />
              <input
                type="text"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                onKeyDown={(e) => e.stopPropagation()}
                placeholder="Search scripts…"
                className="h-7 w-full rounded-sm border border-input bg-background pl-7 pr-2 text-xs outline-none focus-visible:ring-1 focus-visible:ring-ring/40"
                autoFocus
              />
            </div>
          </div>
        ) : null}
        {body ? (
          <>
            <DropdownMenuSeparator />
            {body}
          </>
        ) : null}
        {actionRows.length > 0 ? (
          <>
            <DropdownMenuSeparator />
            {actionRows.map(([key, action, icon]) => (
              <ScriptRow
                key={key}
                label={action.label}
                icon={icon}
                running={runningNames.has(key)}
                onRun={() => runAction(key, action)}
                onStop={() => {
                  const id = terminals?.[key];
                  if (id) void stopScript(id);
                }}
              />
            ))}
          </>
        ) : null}
        {userScriptsOn && shownUserScripts.length > 0 ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuLabel className="pt-1.5 text-[10.5px]">Your scripts</DropdownMenuLabel>
            {shownUserScripts.map((script) => (
              <ScriptRow
                key={`${script.name}\0${script.command}`}
                label={script.name}
                detail={script.command}
                icon={<SquareTerminal className="size-3 text-muted-foreground" />}
                onRun={() => void runUserScript(script)}
              />
            ))}
          </>
        ) : null}
        {userScriptsOn ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => openSettings("extensions")}>
              <Settings2 className="size-3.5 text-muted-foreground" />
              Manage your scripts…
            </DropdownMenuItem>
          </>
        ) : null}
      </DropdownMenuContent>
      </DropdownMenu>
      <RunScriptPaletteModal open={paletteOpen} onOpenChange={setPaletteOpen} />
    </>
  );
}
