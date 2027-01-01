import assert from "node:assert/strict";
import { it } from "node:test";
import { agentsLine, configToSave, foundLine, serverStatus, serverTarget, signInEnd, usesSignIn, whatIsMissing } from "./serverLines.ts";

it("counts the agents that have a server, whatever else it is off for", () => {
  const agents = [{ adapterId: "a" }, { adapterId: "b" }, { adapterId: "c" }];
  assert.equal(agentsLine([], agents), "All agents");
  assert.equal(agentsLine(["gone"], agents), "All agents");
  assert.equal(agentsLine(["a"], agents), "2 of 3 agents");
  assert.equal(agentsLine(["a", "b", "c"], agents), "No agents");
});

it("asks for a sign-in only where there is one", () => {
  assert.equal(usesSignIn({ type: "http", oauth: false, status: "needs-auth" }), true);
  assert.equal(usesSignIn({ type: "http", oauth: true, status: "connected" }), true);
  assert.equal(usesSignIn({ type: "stdio", oauth: false, status: "needs-auth" }), false);
  assert.equal(serverStatus({ type: "stdio", status: "needs-auth" }).label, "Needs a key");
});

it("names where a server is and who has it", () => {
  assert.equal(serverTarget({ type: "stdio", command: "npx", args: ["-y", "a b"] }), 'npx -y "a b"');
  assert.equal(serverTarget({ type: "http", url: "https://x.dev" }), "https://x.dev");
  const agents = [{ adapterId: "a", name: "A" }, { adapterId: "b", name: "B" }];
  assert.equal(foundLine({ agents, project: "" }), "A, B");
  assert.equal(foundLine({ agents, project: "/Users/me/api/" }), "A, B · Only in api");
});

it("saves only what its kind has", () => {
  const all = { command: " npx ", args: ["x"], env: { A: "" }, url: " https://x.dev ", headers: { B: "1" } };
  assert.deepEqual(configToSave({ type: "stdio", ...all }), { type: "stdio", command: "npx", args: ["x"], env: { A: "" } });
  assert.deepEqual(configToSave({ type: "sse", ...all }), { type: "sse", url: "https://x.dev", headers: { B: "1" } });
});

it("says what is missing", () => {
  assert.match(whatIsMissing(" ", { type: "stdio", command: "x" }, []), /name/);
  assert.match(whatIsMissing("a", { type: "stdio", command: "x" }, ["a"]), /already/);
  assert.match(whatIsMissing("a", { type: "stdio", command: " " }, []), /command/);
  assert.match(whatIsMissing("a", { type: "http", url: "x.dev" }, []), /https/);
  assert.equal(whatIsMissing("a", { type: "http", url: "https://x.dev/mcp" }, ["b"]), "");
});

it("knows how a sign-in ended, and doesn't take a check for its end", () => {
  const out = { signedIn: false, checkedAt: 10 };
  const now = (part: object) => ({ status: "needs-auth" as const, detail: "", signedIn: false, checkedAt: 10, ...part });
  assert.equal(signInEnd(out, now({})), "");
  assert.equal(signInEnd(out, now({ checkedAt: 20 })), "", "asked again meanwhile");
  assert.equal(signInEnd(out, now({ checkedAt: 20, detail: "The sign-in was declined." })), "failed");
  assert.equal(signInEnd(out, now({ checkedAt: 20, status: "unknown", signedIn: true })), "done");
  const again = { signedIn: true, checkedAt: 10 };
  assert.equal(signInEnd(again, now({ signedIn: true, status: "connected" })), "");
  assert.equal(signInEnd(again, now({ signedIn: true, status: "connected", checkedAt: 20 })), "done");
  assert.equal(signInEnd(again, now({ signedIn: true, checkedAt: 20, detail: "Too late." })), "failed", "the old one still works");
});

it("sends a client only for a server that has one", () => {
  assert.deepEqual(configToSave({ type: "http", url: " https://a.dev/mcp ", clientId: " " }), { type: "http", url: "https://a.dev/mcp", headers: {} });
  assert.deepEqual(configToSave({ type: "http", url: "https://a.dev/mcp", clientId: "x", clientSecret: "y" }), {
    type: "http", url: "https://a.dev/mcp", headers: {}, clientId: "x", clientSecret: "y",
  });
});
