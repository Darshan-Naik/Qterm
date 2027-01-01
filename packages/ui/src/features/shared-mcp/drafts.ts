import type { ParsedServer } from "./parseServers.ts";
import { whatIsMissing } from "./serverLines.ts";

/** A server on its way to be added. */
export type Draft = ParsedServer & {
  /** Another one is another set of fields. */
  key: number;
  /** Ticked, when there are several. */
  on: boolean;
};

let made = 0;
export const toDraft = (server: ParsedServer): Draft => ({ ...server, key: ++made, on: true });

export const emptyDraft = (): Draft => toDraft({ name: "", config: { type: "stdio" }, required: [] });

/** What it was pasted without and won't work without, or "". It can be added all the same. */
export function valuesNeeded({ config, required }: Draft): string {
  const values = { ...config.env, ...config.headers };
  const empty = required.filter((name) => values[name] === "");
  return empty.length > 0 ? `Needs a value for ${empty.join(", ")}.` : "";
}

/** What keeps one from being added: itself, or another that goes by its name. */
export function draftProblem(draft: Draft, all: readonly Draft[], taken: readonly string[]): string {
  const others = all.filter((d) => d.on && d.key !== draft.key).map((d) => d.name.trim());
  const missing = whatIsMissing(draft.name, draft.config, taken);
  if (missing) return missing;
  return others.includes(draft.name.trim()) ? `Two of these are named “${draft.name.trim()}”.` : "";
}
