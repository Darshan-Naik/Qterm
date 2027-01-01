import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { resolveTerminalLink } from "./terminalLink.ts";

describe("resolveTerminalLink", () => {
  it("accepts http(s) and mailto", () => {
    assert.deepEqual(resolveTerminalLink("https://example.com/x"), {
      kind: "url",
      href: "https://example.com/x",
    });
    assert.equal(resolveTerminalLink("http://example.com")?.kind, "url");
    assert.equal(resolveTerminalLink("mailto:hi@example.com")?.kind, "url");
  });

  it("maps local file URLs", () => {
    assert.deepEqual(resolveTerminalLink("file:///Users/me/src/app.ts"), {
      kind: "file",
      path: "/Users/me/src/app.ts",
    });
  });

  it("takes a session address, and no other in-app link", () => {
    assert.deepEqual(resolveTerminalLink("qterm://session/abc-123"), {
      kind: "session",
      href: "qterm://session/abc-123",
    });
    assert.equal(resolveTerminalLink("qterm://new?path=/tmp&prompt=hi"), null);
    assert.equal(resolveTerminalLink("qterm://session/abc?x=1"), null);
  });

  it("ignores another machine's files and broken escapes", () => {
    assert.equal(resolveTerminalLink("file://build-box/etc/hosts"), null);
    assert.equal(resolveTerminalLink("file:///tmp/%E0%A4%A"), null);
  });

  it("rejects javascript and unknown schemes", () => {
    assert.equal(resolveTerminalLink("javascript:alert(1)"), null);
    assert.equal(resolveTerminalLink("data:text/html,hi"), null);
    assert.equal(resolveTerminalLink("not a url"), null);
    assert.equal(resolveTerminalLink(""), null);
  });
});
