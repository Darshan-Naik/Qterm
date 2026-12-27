import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { Search } from "lucide-react";
import type { AgentAdapter } from "@/hooks/useAgentAdapters";
import { AgentRail } from "./AgentRail";
import { EffortBar } from "./EffortBar";
import { ManageAgentsButton } from "./ManageAgentsButton";
import { ModelOption } from "./ModelOption";
import type { AgentModelPickerProps } from "./AgentModelPicker";
import { pickRow, rowsOf, searchRows, type ModelRow, type PickerModel } from "./modelRows";

type AgentModelListProps = Pick<
  AgentModelPickerProps,
  "agents" | "value" | "switchBlocked" | "switchNote" | "note" | "emptyLabel" | "onChange" | "onClear"
> & {
  modelsOf: (adapterId: string) => readonly PickerModel[];
  modelInForce: (adapterId: string) => PickerModel | null;
  withDefault: boolean;
  initialQuery: string;
  onDone: () => void;
};

const keyOf = (row: ModelRow) => `${row.adapterId}:${row.model?.id ?? ""}`;

/** An agent with only a terminal interface has no models to pick here. */
const describe = (row: ModelRow, agent: AgentAdapter | undefined) =>
  row.model ? row.model.description : agent && !agent.chat ? "Opens in a terminal" : undefined;

/** What the picker opens. Mounted with it, so it starts afresh each time. */
export function AgentModelList({
  agents,
  value,
  modelsOf,
  modelInForce,
  withDefault,
  switchBlocked,
  switchNote,
  note,
  emptyLabel,
  onChange,
  onClear,
  initialQuery,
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
  const listRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    listRef.current?.querySelector('[data-highlighted="true"]')?.scrollIntoView({ block: "nearest" });
  }, [active]);

  const look = (next: string) => {
    setQuery(next);
    setHighlight(0);
  };
  const isBlocked = (row: ModelRow) => !!switchBlocked && row.adapterId !== value?.adapterId;

  const pick = (row: ModelRow | undefined) => {
    if (!row || isBlocked(row)) return;
    // Picked again, it is what the user wants: there was only the effort left to choose.
    if (isPicked(row)) return onDone();
    const moves = row.adapterId !== value?.adapterId;
    onChange(pickRow(value, row), moves ? "agent" : "model");
    // With levels to choose from, they are now along the bottom; unless moving
    // to another agent asks something first.
    if (!row.model?.efforts?.length || (moves && switchNote)) {
      return onDone();
    }
    setShownId(row.adapterId);
    setQuery("");
    const own = everyRow.filter((r) => r.adapterId === row.adapterId);
    setHighlight(Math.max(0, own.findIndex((r) => keyOf(r) === keyOf(row))));
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.nativeEvent.isComposing) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      setHighlight((active + step + rows.length) % Math.max(1, rows.length));
    } else if (event.key === "Enter" && event.target instanceof HTMLInputElement) {
      event.preventDefault();
      pick(rows[active]);
    }
  };

  const current = value && mine && (value.model || !withDefault) ? modelInForce(shownId) : null;
  return (
    <div className="flex h-80 flex-col" onKeyDown={onKeyDown}>
      {note ? (
        <div className="border-b border-border/60 px-3 py-1.5 text-[10.5px] text-muted-foreground">{note}</div>
      ) : null}
      <div className="flex min-h-0 flex-1">
        {/* With one agent there is nothing to choose between: just its models. */}
        {soleAgent ? null : (
          <AgentRail
            agents={agents}
            shownId={shownId}
            pickedId={value?.adapterId}
            onShow={(id) => {
              setShownId(id);
              look("");
            }}
            onManage={onDone}
          />
        )}
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex items-center gap-2 border-b border-border/60 px-2.5 py-1.5">
            <Search className="size-3.5 shrink-0 text-muted-foreground" />
            <input
              autoFocus
              value={query}
              onChange={(event) => look(event.target.value)}
              placeholder={soleAgent && shown ? `Search ${shown.name} models` : "Search every agent's models"}
              aria-label="Search models"
              className="h-6 min-w-0 flex-1 bg-transparent text-xs outline-none placeholder:text-muted-foreground"
            />
            {soleAgent ? <ManageAgentsButton side="top" className="size-6" onManage={onDone} /> : null}
          </div>
          {!searching && !mine && value && (switchBlocked || switchNote) ? (
            <div className="px-3 pt-2 text-[11px] text-muted-foreground">{switchBlocked ?? switchNote}</div>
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
              <div className="px-2 py-4 text-center text-[11.5px] text-muted-foreground">No matching models</div>
            ) : (
              rows.map((row, index) => (
                <ModelOption
                  key={keyOf(row)}
                  agentId={searching && !soleAgent ? row.adapterId : undefined}
                  label={row.model?.label ?? (searching ? `${row.agentName} default model` : "Default model")}
                  description={describe(row, agents.find((a) => a.id === row.adapterId))}
                  selected={isPicked(row)}
                  highlighted={index === active}
                  disabled={isBlocked(row)}
                  onHover={() => setHighlight(index)}
                  onPick={() => pick(row)}
                />
              ))
            )}
          </div>
        </div>
      </div>
      {value && current?.efforts?.length ? (
        <EffortBar
          efforts={current.efforts}
          value={value.effort}
          defaultEffort={current.defaultEffort}
          onPick={(effort) => {
            const { effort: _before, ...rest } = value;
            onChange({ ...rest, model: value.model ?? current.id, ...(effort ? { effort } : {}) }, "effort");
            onDone();
          }}
        />
      ) : null}
    </div>
  );
}
