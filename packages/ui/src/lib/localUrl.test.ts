import assert from "node:assert/strict";
import { test } from "node:test";
import { localPort, withPort } from "./localUrl.ts";

test("an address on the computer that showed it is told from any other", () => {
  assert.equal(localPort("http://localhost:3000/cart?x=1"), 3000);
  assert.equal(localPort("http://127.0.0.1:5173"), 5173);
  assert.equal(localPort("http://0.0.0.0:8000/"), 8000);
  assert.equal(localPort("http://[::1]:4000/"), 4000);
  assert.equal(localPort("http://shop.localhost:3000/"), 3000);
  assert.equal(localPort("https://localhost/"), 443);
  assert.equal(localPort("https://example.com:3000/"), 0);
  assert.equal(localPort("http://localhost.evil.com:3000/"), 0);
  assert.equal(localPort("not a link"), 0);
});

test("it opens at the port that leads there", () => {
  assert.equal(withPort("http://0.0.0.0:3000/cart?x=1#top", 3001), "http://localhost:3001/cart?x=1#top");
  assert.equal(withPort("http://shop.localhost:3000/", 3001), "http://shop.localhost:3001/");
});
