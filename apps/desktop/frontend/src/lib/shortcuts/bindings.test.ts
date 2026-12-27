import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { effectiveChords, resolveBindings } from "./bindings.ts";
import { DEFAULT_BINDINGS } from "./defaults.ts";

describe("resolveBindings", () => {
  it("leaves a key the user chose to the command they gave it", () => {
    const mine = [{ key: "k", codes: ["KeyK"], metaOrCtrl: true, alt: true }];
    const bindings = resolveBindings({ toggleTheme: mine });
    assert.deepEqual(bindings.toggleTheme, mine);
    assert.deepEqual(bindings.searchSessions, []);
  });

  it("takes only the shared key from a command with several", () => {
    const bindings = resolveBindings({ toggleTheme: [{ key: "k", metaOrCtrl: true }] });
    assert.deepEqual(bindings.commandPalette, DEFAULT_BINDINGS.commandPalette.slice(1));
  });

  it("is the defaults with nothing chosen", () => {
    assert.deepEqual(resolveBindings({}), DEFAULT_BINDINGS);
    assert.deepEqual(effectiveChords("searchSessions"), DEFAULT_BINDINGS.searchSessions);
  });
});
