import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { describeLspFailure, dismissLspNotice, lspNotice, recordLspStatus } from "./lspNotices.ts";

describe("describeLspFailure", () => {
  const says = (languageId: string, state: string, detail: string) => {
    const { kind, message } = describeLspFailure(languageId, state, detail);
    return [kind, message];
  };

  it("tells a missing toolchain, a missing package and a failure apart", () => {
    assert.deepEqual(says("typescriptreact", "unavailable", "npm not found on PATH"), [
      "not-installed",
      "TypeScript language server not installed",
    ]);
    assert.deepEqual(says("typescript", "error", "Install failed: E401 for typescript-language-server"), [
      "failed",
      "TypeScript language server couldn’t be installed",
    ]);
    assert.deepEqual(says("javascript", "error", "Server failed to start: Could not find a valid TypeScript installation."), [
      "not-installed",
      "TypeScript isn’t installed in this project",
    ]);
    assert.deepEqual(says("go", "error", "Server failed to start: Cannot find module '@scope/dep'"), [
      "not-installed",
      "Go language server needs “@scope/dep”",
    ]);
    assert.equal(says("go", "error", "Server failed to start: Cannot find module '/opt/x.js'")[0], "failed");
    assert.deepEqual(says("java", "error", "Install failed: Needs Java 21 or newer (found Java 8)"), [
      "not-installed",
      "Java language server needs Java 21 or newer",
    ]);
    assert.deepEqual(says("java", "error", "Language server exited"), ["failed", "Java language server stopped"]);
  });
});

it("stays away once dismissed, until the server has been up", () => {
  recordLspStatus("p", "typescript", "error", "Install failed: 403");
  assert.equal(lspNotice("p", "javascript")?.detail, "Install failed: 403");
  dismissLspNotice({ checkout: "p", languageId: "typescript" });
  recordLspStatus("p", "typescript", "error", "Install failed: 403");
  assert.equal(lspNotice("p", "typescript"), null);
  recordLspStatus("p", "typescript", "ready");
  recordLspStatus("p", "typescript", "error", "Language server exited");
  assert.equal(lspNotice("p", "typescript")?.kind, "failed");
  recordLspStatus("p", "typescript", "ready");
  assert.equal(lspNotice("p", "typescript"), null);
});
