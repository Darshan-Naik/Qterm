import assert from "node:assert/strict";
import { test } from "node:test";
import xterm from "@xterm/xterm";
import { readTerminalTail } from "./terminalTail.ts";

async function printed(data: string, cols = 40) {
  const term = new xterm.Terminal({ cols, rows: 5, scrollback: 2000, allowProposedApi: true });
  await new Promise<void>((done) => term.write(data, done));
  const tail = readTerminalTail(term);
  term.dispose();
  return tail;
}

test("reads what the terminal shows, not what was sent to it", async () => {
  const { text, truncated } = await printed("\x1b[32mstep 1\x1b[0m\r\nloading 10%\rloading 100%\r\nold\x1b[2K\rnew\r\n\r\n");
  assert.equal(text, "step 1\nloading 100%\nnew");
  assert.equal(truncated, false);
});

test("puts a wrapped line back together", async () => {
  const url = `https://example.com/${"a".repeat(60)}`;
  assert.equal((await printed(`open ${url}\r\nthen`, 20)).text, `open ${url}\nthen`);
});

test("keeps only the end of a long output, and says so", async () => {
  const { text, truncated } = await printed(Array.from({ length: 900 }, (_, i) => `line ${i}`).join("\r\n"));
  const lines = text.split("\n");
  assert.equal(lines.length, 200);
  assert.equal(lines.at(-1), "line 899");
  assert.equal(truncated, true);
});
