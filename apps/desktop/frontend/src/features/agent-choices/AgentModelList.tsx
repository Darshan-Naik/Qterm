import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { Loader2, Search } from "lucide-react";
import { nearestEffort } from "@/lib/effort";
import type { AgentAdapter } from "@/hooks/useAgentAdapters";
import { AgentRail } from "./AgentRail";
import { BoostsRow } from "./BoostsRow";
import { EffortColumn } from "./EffortColumn";
import { ManageAgentsButton } from "./ManageAgentsButton";
import { ModelOption } from "./ModelOption";
import type { AgentModelPickerProps } from "./AgentModelPicker";
import { useModelLook } from "./useModelLook";
import { pickRow, rowsOf, searchRows, type ModelRow, type PickerModel } from "./modelRows";

type AgentModelListProps = Pick<
  AgentModelPickerProps,
  "agents" | "value" | "boosts" | "onBoosts" | "switchBlocked" | "note" | "emptyLabel" | "onChange" | "onClear" | "inTerminal"
> & {
  modelsOf: (adapterId: string) => readonly PickerModel[];
  modelInForce: (adapterId: string) => PickerModel | null;
  withDefault: boolean;
  /** The level in force; unset where its model has none. */
  effort?: string;
  /** What was in force before a model with none. */
  heldEffort?: string;
  /** What an agent's new chats start at. */
  usualEffort: (adapterId: string) => string | undefined;
  initialQuery: string;
  /** Not in a window that has no Settings to open. */
  canManage: boolean;
  onDone: () => void;
};

const keyOf = (row: ModelRow) => `${row.adapterId}:${row.model?.id ?? ""}`;

/** One that opens in a terminal has no models to pick here. */
const describe = (row: ModelRow, agent: AgentAdapter | undefined, inTerminal: boolean) =>
  row.model ? row.model.description : inTerminal || (agent && !agent.chat) ? "Opens in a terminal" : undefined;

/** What the picker opens. Mounted with it, so it starts afresh each time. */
export function AgentModelList({
  agents,
  value,
  modelsOf,
  modelInForce,
  withDefault,
  effort: effortInForce,
  heldEffort,
  usualEffort,
  boosts,
  onBoosts,
  switchBlocked,
  note,
  emptyLabel,
  onChange,
  onClear,
  inTerminal,
  initialQuery,
  canManage,
  onDone,
}: AgentModelListProps) {
  const [shownId, setShownId] = useState(value?.adapterId ?? agents[0]?.id ?? "");
  const [query, setQuery] = useState(initialQuery);
  const shown = agents.find((a) => a.id === shownId);
  const mine = shownId === value?.adapterId;
  const soleAgent = agents.every((agent) => agent.id === shownId);
  const searching = query.trim() !== "";

  // A search goes through every agent's models; without one, the shown agent's.
  const everyRow = useMemo(
    () => agents.flatMap((a) => rowsOf(a.id, a.name, modelsOf(a.id), withDefault)),
    [agents, modelsOf, withDefault]
  );
  const rows = useMemo(
    () => (searching ? searchRows(query, everyRow, shownId) : everyRow.filter((row) => row.adapterId === shownId)),
    [searching, query, everyRow, shownId]
  );

  const isPicked = (row: ModelRow) => {
    if (row.adapterId !== value?.adapterId) return false;
    if (!row.model) return !value.model || modelsOf(row.adapterId).length === 0;
    return (!!value.model || !withDefault) && row.model.id === modelInForce(row.adapterId)?.id;
  };
  // Opens on the model in force, or the best match of what it opened with.
  const [highlight, setHighlight] = useState(() => (initialQuery ? 0 : Math.max(0, rows.findIndex(isPicked))));
  const active = Math.min(highlight, rows.length - 1);
  // The level chosen for an agent that isn't picked yet.
  const [nextEffort, setNextEffort] = useState<string>();
  const listRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const levelsRef = useRef<HTMLDivElement>(null);
  const railRef = useRef<HTMLDivElement>(null);
  const looking = useModelLook(shownId, !!shown?.chat && shown.installed && !inTerminal?.(shownId));
  useEffect(() => {
    listRef.current?.querySelector('[data-highlighted="true"]')?.scrollIntoView({ block: "nearest" });
  }, [active]);

  const look = (next: string) => {
    setQuery(next);
    setHighlight(0);
  };
  const isBlocked = (row: ModelRow) => !!switchBlocked && row.adapterId !== value?.adapterId;

  // The level a pick carries on at, where its model has it.
  const wantedFor = (adapterId: string) =>
    (adapterId === value?.adapterId ? undefined : nextEffort) ?? effortInForce ?? heldEffort ?? usualEffort(adapterId);

  const pick = (row: ModelRow | undefined) => {
    if (!row || isBlocked(row)) return;
    if (isPicked(row)) return onDone();
    const moves = row.adapterId !== value?.adapterId;
    onChange(pickRow(row, wantedFor(row.adapterId)), moves ? "agent" : "model");
    // Keep the picker open when the model has effort levels so picking model +
    // effort happens in one open, unless the user already picked a level for
    // another agent first.
    if (!row.model?.efforts?.length || (moves && nextEffort)) return onDone();
    setShownId(row.adapterId);
    setQuery("");
    requestAnimationFrame(() => {
      const levels = levelsRef.current;
      const target =
        levels?.querySelector<HTMLElement>('[aria-checked="true"]:not(:disabled)') ??
        levels?.querySelector<HTMLElement>('[role="radio"]:not(:disabled)');
      target?.focus({ preventScroll: true });
    });
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.nativeEvent.isComposing) return;
    const search = searchRef.current;
    if (event.key === "ArrowLeft" && event.target === search && search.selectionEnd === 0) {
      const tab = railRef.current?.querySelector<HTMLElement>('[aria-selected="true"]');
      if (!tab) return;
      event.preventDefault();
      tab.focus();
      return;
    }
    if (event.key === "ArrowRight" && event.target === searchRef.current && searchRef.current.selectionStart === query.length) {
      const levels = levelsRef.current;
      const level =
        levels?.querySelector<HTMLElement>('[aria-checked="true"]') ?? levels?.querySelector<HTMLElement>('[role="radio"]');
      if (!level) return;
      event.preventDefault();
      level.focus();
    } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      setHighlight((active + step + rows.length) % Math.max(1, rows.length));
    } else if (event.key === "Enter" && event.target instanceof HTMLInputElement) {
      event.preventDefault();
      pick(rows[active]);
    }
  };

  const current = value && mine && (value.model || !withDefault) ? modelInForce(shownId) : null;
  // Of the model it would run on. One that isn't listed has its agent's levels,
  // and one left to the agent has none to pick yet.
  const leftOpen = withDefault && mine && !value?.model;
  const effortModel = leftOpen ? null : (modelInForce(shownId) ?? modelsOf(shownId)[0]);
  const efforts = effortModel?.efforts ?? [];
  const wanted = wantedFor(shownId);
  const effort = (wanted && nearestEffort(wanted, efforts)) || effortModel?.defaultEffort;
  const pickEffort = (level: string) => {
    if (!mine || !value) {
      setNextEffort(level);
      return;
    }
    onChange({ ...value, model: value.model ?? current?.id, effort: level }, "effort");
    onDone();
  };
  return (
    <div className="flex h-[21.5rem] flex-col" onKeyDown={onKeyDown}>
      {note ? (
        <div className="border-b border-border/60 px-3 py-1.5 text-meta text-muted-foreground">{note}</div>
      ) : null}
      <div className="flex min-h-0 flex-1">
        {/* With one agent there is nothing to choose between: just its models. */}
        {soleAgent ? null : (
          <AgentRail
            agents={agents}
            shownId={shownId}
            pickedId={value?.adapterId}
            railRef={railRef}
            onLeave={() => searchRef.current?.focus()}
            onShow={(id) => {
              setShownId(id);
              setQuery("");
              const own = everyRow.filter((row) => row.adapterId === id);
              setHighlight(Math.max(0, own.findIndex((row) => row.model && row.model.id === modelInForce(id)?.id)));
            }}
            onManage={canManage ? onDone : undefined}
          />
        )}
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex items-center gap-1.5 border-b border-border/60 px-2.5 py-1.5">
            <Search className="size-3.5 shrink-0 text-muted-foreground" />
            <input
              ref={searchRef}
              autoFocus
              value={query}
              onChange={(event) => look(event.target.value)}
              placeholder={soleAgent ? "Search models" : "Search all models"}
              aria-label="Search models"
              className="h-6 min-w-0 flex-1 bg-transparent text-xs outline-none placeholder:text-muted-foreground/70"
            />
            {soleAgent && canManage ? <ManageAgentsButton size="sm" onManage={onDone} /> : null}
          </div>
          {!searching && !mine && value && switchBlocked ? (
            <div className="px-3 pt-2 text-meta text-muted-foreground">{switchBlocked}</div>
          ) : null}
          <div ref={listRef} role="listbox" aria-label="Models" className="min-h-0 flex-1 overflow-y-auto p-1">
            {onClear && !searching ? (
              <ModelOption
                label={emptyLabel ?? "Default agent"}
                selected={value === null}
                onPick={() => {
                  onClear();
                  onDone();
                }}
              />
            ) : null}
            {rows.length === 0 ? (
              <div className="px-2 py-4 text-center text-xs text-muted-foreground">No matching models</div>
            ) : (
              rows.map((row, index) => (
                <ModelOption
                  key={keyOf(row)}
                  agentId={searching && !soleAgent ? row.adapterId : undefined}
                  label={row.model?.label ?? (searching ? `${row.agentName} default model` : "Default model")}
                  description={describe(row, agents.find((a) => a.id === row.adapterId), !!inTerminal?.(row.adapterId))}
                  // Two of a name are told apart by what they say of themselves.
                  described={!row.model || rows.some((r) => r !== row && r.model?.label === row.model?.label)}
                  selected={isPicked(row)}
                  highlighted={index === active}
                  disabled={isBlocked(row)}
                  onHover={() => setHighlight(index)}
                  onPick={() => pick(row)}
                />
              ))
            )}
            {looking && !searching && modelsOf(shownId).length === 0 ? (
              <div className="flex items-center gap-1.5 px-2 py-2 text-meta text-muted-foreground">
                <Loader2 className="size-3 animate-spin" />
                Loading models…
              </div>
            ) : null}
          </div>
        </div>
        <EffortColumn
          listRef={levelsRef}
          efforts={efforts}
          value={effort}
          defaultEffort={effortModel?.defaultEffort}
          empty={effortModel ? "No effort levels" : "Default"}
          disabled={!!switchBlocked && !mine}
          onPick={pickEffort}
          onLeave={() => searchRef.current?.focus()}
        />
      </div>
      {mine && onBoosts && modelsOf(shownId).some((m) => m.speeds?.length || m.ultracode) ? (
        <BoostsRow model={current} boosts={boosts ?? {}} onChange={onBoosts} />
      ) : null}
    </div>
  );
}
