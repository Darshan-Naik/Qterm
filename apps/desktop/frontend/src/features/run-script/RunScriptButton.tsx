import { Fragment, useEffect, useMemo, useState } from "react";
import { Download, Eraser, Play, Plus, Settings2, SquareTerminal } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSearch,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import { BarMenuTrigger, useBarPlacement } from "@/components/bar-item";
import { IconButton } from "@/components/ui/icon-button";
import { WithTooltip } from "@/components/ui/tooltip";
import { useActiveExtensions } from "@/features/extensions";
import { useExclusiveMenu } from "@/hooks/useExclusiveMenu";
import { useMenuTooltipGate } from "@/hooks/useMenuTooltipGate";
import { useShortcutLabel } from "@/hooks/useShortcutLabel";
import { fuzzyMatches } from "@/lib/fuzzy";
import { cn } from "@/lib/utils";
import { openSettings } from "@/store/ui";
import { PackageManagerBadge } from "./PackageManagerBadge";
import { RuntimeLabel } from "./RuntimeLabel";
import { ScriptGroupActions } from "./ScriptGroupActions";
import { ScriptRow } from "./ScriptRow";
import { USER_SCRIPTS_EXTENSION, listUserScripts, runUserScript } from "./runScript";
import { CLEAN_KEY, INSTALL_KEY, groupScripts } from "./scripts";
import { useScriptRunner } from "./useScriptRunner";
import { useQueryWhen } from "@/queries/useQueryWhen";

/** The active project's scripts, the user's own for it among them. */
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

  const userScriptsOn = useActiveExtensions().some((e) => e.id === USER_SCRIPTS_EXTENSION);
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

  const scripts = useMemo(() => (data?.scripts ?? []).map((s) => s.name), [data]);
  const groups = useMemo(
    () => groupScripts(scripts.filter((n) => fuzzyMatches(filter, n)), { running, pinned, recent }),
    [scripts, filter, running, pinned, recent]
  );
  const shownUserScripts = (userScripts ?? []).filter((s) => fuzzyMatches(filter, s.name));

  const actions = filter
    ? []
    : ([
        [INSTALL_KEY, data?.install, <Download className="text-muted-foreground" />, "default"],
        [CLEAN_KEY, data?.clean, <Eraser />, "danger"],
      ] as const);

  // The dialogs these open come after the menu has gone.
  const leaveTo = (next: () => void) => () => {
    onOpenChange(false);
    next();
  };

  let body: React.ReactNode;
  if (runner.loading) {
    body = <div className="px-2 py-1.5 text-xs text-muted-foreground">Loading…</div>;
  } else if (scripts.length === 0) {
    body = shownUserScripts.length ? null : (
      <div className="px-2 py-1.5 text-xs text-muted-foreground">No scripts yet. Click + to add one.</div>
    );
  } else if (groups.length === 0) {
    body = <div className="px-2 py-1.5 text-xs text-muted-foreground">No scripts match “{filter}”</div>;
  } else {
    body = groups.map((group) => (
      <Fragment key={group.id}>
        <DropdownMenuLabel className="flex items-center gap-1.5">
          {group.label}
          <ScriptGroupActions
            group={group}
            onRunAll={leaveTo(() => void runner.runAll(group.names))}
            onStopAll={() => void runner.stopAll(group.names)}
          />
        </DropdownMenuLabel>
        {group.names.map((name) => {
          const live = running.has(name);
          const own = !!runner.scripts.get(name)?.customId;
          return (
            <ScriptRow
              key={name}
              label={name}
              icon={<Play className="text-muted-foreground" />}
              running={live}
              pinned={pinned.includes(name)}
              onRun={() => void runner.run(name)}
              onTogglePin={() => runner.togglePin(name)}
              onEdit={own ? leaveTo(() => runner.edit(name)) : undefined}
              onDelete={own ? leaveTo(() => void runner.remove(name)) : undefined}
              onStop={live ? () => void runner.stop(name) : undefined}
              onView={!live && runner.viewable.has(name) ? leaveTo(() => void runner.view(name)) : undefined}
            />
          );
        })}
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
              running.size > 0 && "text-status-running"
            )}
            {...tipTriggerProps}
          >
            <Play className="size-4" />
          </Button>
        </BarMenuTrigger>
      </WithTooltip>
      <DropdownMenuContent
        side={side}
        align={align}
        className="flex w-64 flex-col overflow-hidden"
        onCloseAutoFocus={(e) => e.preventDefault()}
      >
        <DropdownMenuSearch
          value={filter}
          onChange={setFilter}
          placeholder="Search scripts…"
          action={
            <IconButton label="Add script" className="-my-1 -mr-1" onClick={leaveTo(() => runner.edit())}>
              <Plus />
            </IconButton>
          }
        />
        <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden">
        {data?.runtime || data?.packageManager || data?.badge ? (
          <DropdownMenuLabel className="flex items-center justify-between gap-1.5">
            Scripts
            <span className="flex min-w-0 items-center gap-1.5">
              {data.runtime ? <RuntimeLabel runtime={data.runtime} /> : null}
              {data.packageManager ? (
                <PackageManagerBadge
                  effective={data.packageManager}
                  detected={data.detectedPackageManager}
                  onCycle={() => void runner.cyclePackageManager()}
                />
              ) : data.badge ? (
                <span className="rounded border border-border/60 px-1.5 py-0.5 text-micro font-medium">{data.badge}</span>
              ) : null}
            </span>
          </DropdownMenuLabel>
        ) : null}
        {body}
        {userScriptsOn && shownUserScripts.length > 0 ? (
          <>
            <DropdownMenuLabel>Your scripts</DropdownMenuLabel>
            {shownUserScripts.map((script) => (
              <ScriptRow
                key={`${script.name}\0${script.command}`}
                label={script.name}
                detail={script.command}
                icon={<SquareTerminal className="text-muted-foreground" />}
                onRun={() => void runUserScript(script)}
              />
            ))}
          </>
        ) : null}
        {actions.some(([, action]) => action) ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuLabel>Maintenance</DropdownMenuLabel>
            {actions.map(([key, action, icon, tone]) =>
              action ? (
                <ScriptRow
                  key={key}
                  label={action.label}
                  icon={icon}
                  tone={tone}
                  running={running.has(key)}
                  onRun={() => void runner.runAction(key, action)}
                  onStop={running.has(key) ? () => void runner.stop(key) : undefined}
                  onView={
                    !running.has(key) && runner.viewable.has(key) ? leaveTo(() => void runner.view(key)) : undefined
                  }
                />
              ) : null
            )}
          </>
        ) : null}
        {userScriptsOn ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => openSettings("extensions")}>
              <Settings2 className="size-3.5 text-muted-foreground" />
              Manage your scripts
            </DropdownMenuItem>
          </>
        ) : null}
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
