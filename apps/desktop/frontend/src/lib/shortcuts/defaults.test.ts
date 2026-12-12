import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_BINDINGS, SHORTCUT_META } from "./defaults.ts";
import type { KeyChord } from "./types.ts";

// Same shape as chordId, minus the codes: two defaults on one key collide
// whatever codes they list.
const chordKey = (c: KeyChord): string =>
  [c.ctrlOnly ? "ctrlOnly" : c.metaOrCtrl ? "mod" : "", c.alt ? "alt" : "", c.shift ? "shift" : "", c.key.toLowerCase()]
    .filter(Boolean)
    .join("+");

describe("DEFAULT_BINDINGS", () => {
  it("gives every chord to one shortcut only", () => {
    const owners = new Map<string, string>();
    for (const [id, chords] of Object.entries(DEFAULT_BINDINGS)) {
      for (const chord of chords) {
        const key = chordKey(chord);
        const owner = owners.get(key);
        assert.equal(owner, undefined, `${id} and ${owner} share ${key}`);
        owners.set(key, id);
      }
    }
  });

  it("has no duplicate ids in SHORTCUT_META", () => {
    const seen = new Set<string>();
    for (const meta of SHORTCUT_META) {
      assert.ok(!seen.has(meta.id), `duplicate shortcut meta id: ${meta.id}`);
      seen.add(meta.id);
    }
  });
});
