import { Fragment, useEffect, useMemo, useState } from "react";
import { Download, Eraser, Play, Search, Settings2, SquareTerminal } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import { BarMenuTrigger, useBarPlacement } from "@/components/bar-item";
import { WithTooltip } from "@/components/ui/tooltip";
import { useAppExtensions } from "@/features/extensions";
import { useExclusiveMenu } from "@/hooks/useExclusiveMenu";
import { useMenuTooltipGate } from "@/hooks/useMenuTooltipGate";
import { useShortcutLabel } from "@/hooks/useShortcutLabel";
import { fuzzyMatches } from "@/lib/fuzzy";
import { keepKeysInField } from "@/lib/menuField";
import { cn } from "@/lib/utils";
import { openSettings } from "@/store/ui";
import { PackageManagerBadge } from "./PackageManagerBadge";
import { RuntimeLabel } from "./RuntimeLabel";
import { ScriptGroupLabel } from "./ScriptGroupLabel";
import { ScriptRow } from "./ScriptRow";
import { USER_SCRIPTS_EXTENSION, listUserScripts, runUserScript } from "./runScript";
import { CLEAN_KEY, INSTALL_KEY, groupScripts, type Action } from "./scripts";
import { useScriptRunner } from "./useScriptRunner";
import { useQueryWhen } from "@/queries/useQueryWhen";

const SEARCH_THRESHOLD = 5;

const LEGACY_CHIP_KEY = `${USER_SCRIPTS_EXTENSION}:scripts`;

/** The active project's scripts, plus the user's own scripts. */
export function RunScriptButton() {
  const [open, setOpen] = useExclusiveMenu("titlebar-run-script");
  const { suppressTip, suppressTipAfterMenuClose, tipTriggerProps } = useMenuTooltipGate();
  const shortcut = useShortcutLabel("scriptRunner");
  const [filter, setFilter] = useState("");
  const { side, align } = useBarPlacement();

  const onOpenChange = (next: boolean) => {
    setOpen(next);
    if (next) return;
    setFilter("");
    suppressTipAfterMenuClose();
  };

  const userScriptsOn = useAppExtensions().some((e) => e.id === USER_SCRIPTS_EXTENSION && e.enabled);
  const runner = useScriptRunner(open);
  const { data, running, pinned, recent } = runner;
  const userScriptsQuery = useQueryWhen(["user-scripts"], {
    fetcher: listUserScripts,
    enabled: userScriptsOn,
    staleTime: 5_000,
    persist: false,
  });
  useEffect(() => {
    if (open && userScriptsOn) void userScriptsQuery.refetch();
  }, [open, userScriptsOn]);
  const userScripts = userScriptsQuery.data;

  useEffect(() => {
    const onOpen = (e: Event) => {
      if ((e as CustomEvent<unknown>).detail === LEGACY_CHIP_KEY) setOpen(true);
    };
    window.addEventListener("qterm:open-extension-chip", onOpen);
    return () => window.removeEventListener("qterm:open-extension-chip", onOpen);
  }, [setOpen]);

  const scripts = useMemo(() => (data?.scripts ?? []).map((s) => s.name), [data]);
  const groups = useMemo(
    () => groupScripts(scripts.filter((n) => fuzzyMatches(filter, n)), { running, pinned, recent }),
    [scripts, filter, running, pinned, recent]
  );
  const shownUserScripts = (userScripts ?? []).filter((s) => fuzzyMatches(filter, s.name));

  const maintenance: [string, Action | undefined, React.ReactNode][] = [
    [INSTALL_KEY, data?.install ?? undefined, <Download className="size-3 text-muted-foreground" />],
    [CLEAN_KEY, data?.clean ?? undefined, <Eraser className="size-3 text-muted-foreground" />],
  ];
  const actionRows = filter
    ? []
    : maintenance.filter((m): m is [string, Action, React.ReactNode] => !!m[1]);

  let body: React.ReactNode;
  if (runner.loading) {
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
        <ScriptGroupLabel
          group={group}
          onRunAll={() => {
            setOpen(false);
            void runner.runAll(group.names);
          }}
          onStopAll={() => void runner.stopAll(group.names)}
        />
        {group.names.map((name) => (
          <ScriptRow
            key={name}
            label={name}
            icon={<Play className="size-3 text-muted-foreground" />}
            running={running.has(name)}
            pinned={pinned.includes(name)}
            onRun={() => void runner.run(name)}
            onTogglePin={() => runner.togglePin(name)}
            onStop={() => void runner.stop(name)}
          />
        ))}
      </Fragment>
    ));
  }

  return (
    <DropdownMenu modal={false} open={open} onOpenChange={onOpenChange}>
      <WithTooltip label="Run script" shortcut={shortcut} side={side} disabled={open || suppressTip}>
        <BarMenuTrigger open={open} onOpenChange={onOpenChange} asChild disabled={!runner.projectId}>
          <Button
            size="icon"
            variant="ghost"
            aria-label="Run script"
            className={cn(
              "size-7 shrink-0 rounded-md titlebar-no-drag",
              open ? "bg-accent text-accent-foreground" : "text-foreground/80",
              running.size > 0 && "text-[var(--color-status-running)]"
            )}
            {...tipTriggerProps}
          >
            <Play className="size-3.5" />
          </Button>
        </BarMenuTrigger>
      </WithTooltip>
      <DropdownMenuContent
        side={side}
        align={align}
        className="w-64"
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
                onCycle={() => void runner.cyclePackageManager()}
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
                onKeyDown={keepKeysInField}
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
                running={running.has(key)}
                onRun={() => void runner.runAction(key, action)}
                onStop={() => void runner.stop(key)}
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
  );
}
