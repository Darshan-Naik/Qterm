import type { FuzzyKey } from "@/lib/fuzzy";
import type { UserScript } from "./runScript.ts";
import { CLEAN_KEY, INSTALL_KEY, groupScripts, type Action, type Script, type ScriptGroup } from "./scripts.ts";

/** One row of the script palette. */
export type ScriptItem = {
  key: string;
  label: string;
  detail: string;
  /** Which heading it stands under. */
  section: string;
  /** Its group, for those that can be run or stopped together. */
  group?: ScriptGroup;
  kind: "project" | "install" | "clean" | "saved";
  /** What the runner knows it by. */
  name: string;
  custom: boolean;
};

export const SCRIPT_KEYS: readonly FuzzyKey<ScriptItem>[] = [
  { text: (item) => item.label },
  { text: (item) => item.detail, weight: 0.5 },
];

/**
 * Everything the palette can run, in the order it stands there: scripts first,
 * so opening it and pressing Enter runs one, and what deletes last.
 */
export function scriptItems(opts: {
  scripts: ReadonlyMap<string, Script>;
  running: ReadonlySet<string>;
  pinned: string[];
  recent: string[];
  saved: UserScript[];
  install?: Action | null;
  clean?: Action | null;
}): ScriptItem[] {
  const { scripts, saved, install, clean, ...known } = opts;
  const items: ScriptItem[] = [];
  for (const group of groupScripts([...scripts.keys()], known)) {
    for (const name of group.names) {
      const script = scripts.get(name);
      items.push({
        key: `project:${name}`,
        label: name,
        detail: script?.command ?? "",
        section: group.label,
        group,
        kind: "project",
        name,
        custom: !!script?.customId,
      });
    }
  }
  for (const { name, command } of saved) {
    items.push({
      key: `saved:${name}\0${command}`,
      label: name,
      detail: command,
      section: "Your scripts",
      kind: "saved",
      name,
      custom: false,
    });
  }
  for (const [kind, key, action] of [
    ["install", INSTALL_KEY, install],
    ["clean", CLEAN_KEY, clean],
  ] as const) {
    if (!action) continue;
    items.push({
      key: `action:${kind}`,
      label: action.label,
      detail: action.command,
      section: "Maintenance",
      kind,
      name: key,
      custom: false,
    });
  }
  return items;
}
