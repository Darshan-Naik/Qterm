import assert from "node:assert/strict";
import { it } from "node:test";
import type { ChatMcpServer, McpServerStatus } from "../session-inspector/types.ts";
import { groupServers, mergeServers, serversSummary, serverStatus, sortServers } from "./liveServers.ts";

const known = (name: string, over: Partial<McpServerStatus> = {}): McpServerStatus => ({
  name, kind: "server", target: "", status: "connected", ...over,
});
const inChat = (name: string, over: Partial<ChatMcpServer> = {}): ChatMcpServer => ({ name, status: "connected", ...over });

it("takes a chat's word on a server over the agent's list, by either of its names", () => {
  const [a, b] = mergeServers(
    [known("docs", { agentName: "acct Docs", status: "failed" }), known("local")],
    [inChat("acct Docs"), inChat("local", { status: "needs-auth" })]
  );
  assert.equal(serverStatus(a), "connected");
  assert.equal(serverStatus(b), "needs-auth");
});

it("adds a server only the chat has, once", () => {
  const merged = mergeServers([known("a")], [inChat("a"), inChat("only here")]);
  assert.deepEqual(merged.map((s) => s.name), ["a", "only here"]);
});

it("lists what needs the user first, and one switched off isn't that", () => {
  const merged = mergeServers(
    [known("beta"), known("zeta", { status: "failed" }), known("alpha", { status: "needs-auth" }), known("off", { status: "failed" })],
    [inChat("off", { status: "failed", disabled: true })]
  );
  assert.deepEqual(sortServers(merged).map((s) => s.name), ["alpha", "zeta", "beta", "off"]);
  assert.equal(serversSummary(merged), "2 to reconnect");
  assert.equal(serversSummary(mergeServers([known("a"), known("b")], [inChat("b", { disabled: true })])), "1 connected");
});

it("groups by where a server comes from, leaving out empty groups", () => {
  const groups = groupServers([known("s"), known("c", { kind: "connector", status: "failed" }), known("d", { kind: "connector" })]);
  assert.deepEqual(groups.map((g) => [g.label, g.servers.length, g.problems]), [["Connectors", 2, 1], ["Servers", 1, 0]]);
});
