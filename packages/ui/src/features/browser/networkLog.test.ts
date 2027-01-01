import assert from "node:assert/strict";
import { test } from "node:test";
import { isFailedRequest, matchesRequest, prettyText, requestName, requestStatus } from "./networkLog.ts";

const entry = (over = {}) => ({
  id: "a-1",
  method: "GET",
  url: "https://api.example.com/v1/items?page=2",
  status: 200,
  type: "fetch",
  at: 0,
  ...over,
});

test("only requests that went wrong count as failed", () => {
  const cases: [object, boolean, string][] = [
    [{}, false, "200"],
    [{ status: 404 }, true, "404"],
    [{ status: 0, error: "Load failed" }, true, "failed"],
    [{ status: 0, pending: true }, false, "…"],
    [{ status: 0, error: "cancelled" }, false, "cancelled"],
  ];
  for (const [over, failed, status] of cases) {
    assert.equal(isFailedRequest(entry(over)), failed, status);
    assert.equal(requestStatus(entry(over)), status);
  }
});

test("a request is found by any part a developer would type", () => {
  assert.ok(matchesRequest(entry(), ""));
  assert.ok(matchesRequest(entry(), "items"));
  assert.ok(matchesRequest(entry({ status: 500 }), "500"));
  assert.ok(!matchesRequest(entry(), "users"));
});

test("names and bodies read well", () => {
  assert.equal(requestName("https://api.example.com/v1/items?page=2"), "items?page=2");
  assert.equal(requestName("https://api.example.com/"), "api.example.com");
  assert.equal(requestName("not a url"), "not a url");
  assert.equal(prettyText('{"a":1}'), '{\n  "a": 1\n}');
  assert.equal(prettyText("plain"), "plain");
});
