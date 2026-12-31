import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  agentInsertText,
  expandSnippetBody,
  snippetTarget,
  snippetWriteText,
  keywordExpandPayload,
  canSaveSnippet,
  snippetsEqual,
} from "./expand.ts";
import { snippetCardPreview, snippetCardTitle } from "./display.ts";

describe("expandSnippetBody", () => {
  it("replaces {cwd}", () => {
    assert.equal(expandSnippetBody("cd {cwd}", { cwd: "/tmp/app" }), "cd /tmp/app");
    assert.equal(expandSnippetBody("echo {CWD}", { cwd: "/x" }), "echo /x");
    assert.equal(expandSnippetBody("pwd", { cwd: "/x" }), "pwd");
  });
});

describe("snippetWriteText", () => {
  it("appends a newline only when sending", () => {
    assert.equal(snippetWriteText("ls", false), "ls");
    assert.equal(snippetWriteText("ls", true), "ls\n");
    assert.equal(snippetWriteText("ls\n", true), "ls\n");
  });
});

describe("keywordExpandPayload", () => {
  const gs = { id: "1", name: "Git status", body: "git status", keyword: "gs", send: true };

  it("expands gs plus Return to git status", () => {
    const got = keywordExpandPayload("% gs", [gs]);
    assert.equal(got, "\x7f\x7fgit status\n");
  });

  it("does not expand idle text", () => {
    assert.equal(keywordExpandPayload("% git status", [gs]), null);
    assert.equal(keywordExpandPayload("% ", [gs]), null);
  });

  it("deletes trailing spaces after the keyword", () => {
    const got = keywordExpandPayload("% gs  ", [gs]);
    assert.equal(got, "\x7f\x7f\x7f\x7fgit status\n");
  });

  it("skips Return when send is off", () => {
    const got = keywordExpandPayload("gs", [{ ...gs, send: false }]);
    assert.equal(got, "\x7f\x7fgit status");
  });
});

describe("canSaveSnippet", () => {
  it("requires a command body", () => {
    assert.equal(canSaveSnippet({ id: "1", name: "Git", body: "" }), false);
    assert.equal(canSaveSnippet({ id: "1", name: "", body: "   " }), false);
    assert.equal(canSaveSnippet({ id: "1", name: "", body: "git status" }), true);
  });
});

describe("snippetsEqual", () => {
  it("treats missing keyword and send false as equal", () => {
    const a = { id: "1", name: "A", body: "ls" };
    const b = { id: "1", name: "A", body: "ls", keyword: "", send: false };
    assert.equal(snippetsEqual(a, b), true);
    assert.equal(snippetsEqual(a, { ...b, send: true }), false);
  });

  it("detects edits to scope, terminal mode, and shortcut chord", () => {
    const base = { id: "1", name: "Dev", body: "pnpm dev" };
    assert.equal(snippetsEqual(base, { ...base, projectId: "p1" }), false);
    assert.equal(snippetsEqual(base, { ...base, newTerminal: true }), false);
    assert.equal(snippetsEqual(base, { ...base, chord: { key: "g", metaOrCtrl: true } }), false);
    assert.equal(
      snippetsEqual(
        { ...base, chord: { key: "G", metaOrCtrl: true } },
        { ...base, chord: { key: "g", metaOrCtrl: true } }
      ),
      true
    );
  });
});

describe("snippetCardTitle", () => {
  it("prefers the name, then the first command line", () => {
    assert.equal(snippetCardTitle({ name: "Status", body: "git status" }), "Status");
    assert.equal(snippetCardTitle({ name: "  ", body: "git status\ngit diff" }), "git status");
    assert.equal(snippetCardTitle({ name: "", body: "" }), "Untitled snippet");
  });
});

describe("snippetCardPreview", () => {
  it("hides a preview that would repeat the title", () => {
    assert.equal(snippetCardPreview({ name: "", body: "git status" }), "");
    assert.equal(snippetCardPreview({ name: "Status", body: "git status" }), "git status");
    assert.equal(snippetCardPreview({ name: "Status", body: "git status\ngit diff" }), "git status git diff");
  });
});

import { snippetApplies, snippetsFor } from "./scope.ts";
import { sanitizeSnippets } from "./sanitize.ts";

describe("snippet scope", () => {
  const global = { id: "g", projectId: undefined };
  const mine = { id: "m", projectId: "p1" };
  const theirs = { id: "t", projectId: "p2" };

  it("puts the project's own first and hides other projects'", () => {
    assert.deepEqual(snippetsFor([global, mine, theirs], "p1").map((s) => s.id), ["m", "g"]);
    assert.deepEqual(snippetsFor([global, mine, theirs], null).map((s) => s.id), ["g"]);
  });

  it("knows where a snippet applies", () => {
    assert.ok(snippetApplies(global, "p9"));
    assert.ok(snippetApplies(mine, "p1"));
    assert.ok(!snippetApplies(mine, "p2"));
  });

  it("keeps scope and new terminal through sanitizing", () => {
    const [s] = sanitizeSnippets([{ id: "1", name: "Dev", body: "pnpm dev", projectId: " p1 ", newTerminal: true }]);
    assert.equal(s.projectId, "p1");
    assert.equal(s.newTerminal, true);
    const [plain] = sanitizeSnippets([{ id: "2", name: "Ls", body: "ls", newTerminal: "yes" }]);
    assert.equal(plain.projectId, undefined);
    assert.equal(plain.newTerminal, undefined);
  });
});

describe("snippetTarget", () => {
  it("routes by session kind and view", () => {
    assert.equal(snippetTarget(undefined), "terminal");
    assert.equal(snippetTarget({ kind: "terminal" }), "terminal");
    assert.equal(snippetTarget({ kind: "agent", view: "chat" }), "chat");
    assert.equal(snippetTarget({ kind: "agent", view: "cli" }), "agent-terminal");
    assert.equal(snippetTarget({ kind: "agent" }), "agent-terminal");
  });
});

describe("agentInsertText", () => {
  it("bracket-pastes multi-line text so it is not sent early", () => {
    assert.equal(agentInsertText("one line"), "one line");
    assert.equal(agentInsertText("a\r\nb\n"), "\x1b[200~a\nb\x1b[201~");
    assert.equal(agentInsertText("trailing\n"), "trailing");
  });
});
