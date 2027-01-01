import { nearestEffort } from "../../lib/effort.ts";
import { fuzzyRank, type FuzzyKey } from "../../lib/fuzzy.ts";

/** An agent, on one of its models or on the one it runs by default. */
export type AgentPick = { adapterId: string; model?: string; effort?: string };

export type PickerModel = {
  id: string;
  label: string;
  description?: string;
  efforts?: string[];
  defaultEffort?: string;
  /** Faster ways it can answer, beside its standard speed. */
  speeds?: ModelSpeed[];
  /** It can run in ultracode. */
  ultracode?: boolean;
  /** It can't run in the auto mode, though its agent has one. */
  noAuto?: boolean;
};

export type ModelSpeed = { id: string; label: string };

/** What a chat can spend more on, each off until the user turns it on for that chat. */
export type ChatBoosts = { speed?: string; ultracode?: boolean };

/** One row of the picker: a model of an agent, or null for whichever it runs by default. */
export type ModelRow = { adapterId: string; agentName: string; model: PickerModel | null };

const ROW_KEYS: FuzzyKey<ModelRow>[] = [
  { text: ({ agentName, model }) => `${agentName} ${model?.label ?? ""}` },
  { text: ({ model }) => model?.label },
  { text: ({ model }) => model?.id, weight: 0.8 },
  { text: ({ model }) => model?.description, weight: 0.4 },
];
/** Of two as good, the agent being looked at has the one meant. */
const SHOWN_BOOST = 0.05;

/** An agent never run in a chat yet hasn't said what it offers. */
export function rowsOf(adapterId: string, agentName: string, models: readonly PickerModel[], withDefault: boolean): ModelRow[] {
  const own = models.map((model): ModelRow => ({ adapterId, agentName, model }));
  return withDefault || own.length === 0 ? [{ adapterId, agentName, model: null }, ...own] : own;
}

/** What a search finds, among every agent's models. */
export function searchRows(query: string, rows: readonly ModelRow[], shownId: string): ModelRow[] {
  return fuzzyRank(query, rows, {
    keys: ROW_KEYS,
    boost: (row) => (row.adapterId === shownId ? SHOWN_BOOST : 0),
  });
}

/**
 * What picking a row makes of the pick: the effort in force carries over to it,
 * as the nearest level its model has.
 */
export function pickRow({ adapterId, model }: ModelRow, wanted: string | undefined): AgentPick {
  const effort = wanted && model ? nearestEffort(wanted, model.efforts) : undefined;
  return {
    adapterId,
    ...(model?.id ? { model: model.id } : {}),
    ...(effort ? { effort } : {}),
  };
}
