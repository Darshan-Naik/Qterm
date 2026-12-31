import { NAV, type SettingsNavItem } from "./nav.ts";
import { SETTINGS, settingRowId, type SettingNeed, type SettingSpec } from "./settingsCatalog.ts";

/**
 * What the search in Settings looks through: every setting in the catalog, and
 * every page. Stricter than the app's fuzzy search on purpose: each word typed
 * must start a word of the entry, so scattered letters never match.
 */
export type SettingHit = {
  page: SettingsNavItem;
  label: string;
  /** The row to go to; null for a whole page. */
  rowId: string | null;
};

type Indexed = SettingHit & { fields: [words: string[], weight: number][]; needs?: SettingNeed };

const MAX_HITS = 12;

const words = (text = ""): string[] =>
  text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);

const INDEX: Indexed[] = [
  ...NAV.map((page): Indexed => ({
    page,
    label: page.label,
    rowId: null,
    fields: [
      [words(page.label), 4],
      [words(page.keywords), 3],
      [words(page.description), 2],
    ],
  })),
  ...Object.values<SettingSpec>(SETTINGS).map((spec): Indexed => {
    const page = NAV.find((n) => n.id === spec.page)!;
    return {
      page,
      label: spec.label,
      rowId: settingRowId(spec.label),
      fields: [
        [words(spec.label), 4],
        [(spec.terms ?? []).flatMap(words), 3],
        [words(spec.description), 2],
        [words(page.label), 1],
      ],
      needs: spec.needs,
    };
  }),
];

/** How well a typed word fits an entry: a whole word best, the start of one next. 0 for not at all. */
function wordScore(typed: string, fields: Indexed["fields"]): number {
  let best = 0;
  for (const [list, weight] of fields) {
    for (const word of list) {
      if (word === typed) best = Math.max(best, weight);
      else if (word.startsWith(typed)) best = Math.max(best, weight * 0.75);
    }
  }
  return best;
}

export function searchSettings(query: string, has: ReadonlySet<SettingNeed>): SettingHit[] {
  const typed = words(query);
  if (!typed.length) return [];
  return INDEX.flatMap((entry) => {
    if (entry.needs && !has.has(entry.needs)) return [];
    const scores = typed.map((word) => wordScore(word, entry.fields));
    return scores.includes(0) ? [] : [{ entry, score: scores.reduce((a, b) => a + b) }];
  })
    .sort((a, b) => b.score - a.score || a.entry.label.length - b.entry.label.length)
    .slice(0, MAX_HITS)
    .map(({ entry: { page, label, rowId } }) => ({ page, label, rowId }));
}
