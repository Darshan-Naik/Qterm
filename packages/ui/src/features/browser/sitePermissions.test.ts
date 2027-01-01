import assert from "node:assert/strict";
import { test } from "node:test";
import { permissionQuestion, siteOrigin, withRequest, withoutRequest } from "./sitePermissions.ts";

const ask = (id: string, permissions: string[]) =>
  ({ id, tabId: "t", origin: "https://meet.example.com", permissions });

test("the question names what is wanted", () => {
  assert.equal(permissionQuestion(ask("1", ["camera"])), "wants to use your camera.");
  assert.equal(
    permissionQuestion(ask("1", ["camera", "microphone"])),
    "wants to use your camera and your microphone."
  );
});

test("answers are kept per web origin only", () => {
  assert.equal(siteOrigin("https://meet.example.com/room?x=1"), "https://meet.example.com");
  assert.equal(siteOrigin("http://localhost:5173/a"), "http://localhost:5173");
  for (const url of ["about:blank", "file:///a/b.html", "", undefined]) assert.equal(siteOrigin(url), "");
});

test("a request is listed once and goes when settled", () => {
  const one = withRequest(withRequest([], ask("1", ["camera"])), ask("1", ["camera"]));
  assert.equal(one.length, 1);
  assert.deepEqual(withoutRequest(one, "1"), []);
  assert.equal(withoutRequest(one, "2"), one);
});
