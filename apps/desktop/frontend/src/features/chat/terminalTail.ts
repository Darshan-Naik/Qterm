import type { Terminal } from "@xterm/xterm";

// How much of a terminal the chat shows: its last lines.
const MAX_LINES = 200;
const SCAN_ROWS = 600;

/**
 * The last lines on a terminal's screen, with a line that was wrapped over
 * several rows put back together, so a long address stays one address.
 */
export function readTerminalTail(terminal: Terminal): { text: string; truncated: boolean } {
  const buffer = terminal.buffer.active;
  const from = Math.max(0, buffer.length - SCAN_ROWS);
  const lines: string[] = [];
  for (let y = from; y < buffer.length; y++) {
    const row = buffer.getLine(y);
    if (!row) continue;
    // A row the next one carries on from keeps its trailing spaces.
    const carriesOn = buffer.getLine(y + 1)?.isWrapped ?? false;
    const text = row.translateToString(!carriesOn);
    if (row.isWrapped && lines.length > 0) lines[lines.length - 1] += text;
    else lines.push(text);
  }
  while (lines.length > 0 && !lines[lines.length - 1].trim()) lines.pop();
  return { text: lines.slice(-MAX_LINES).join("\n"), truncated: from > 0 || lines.length > MAX_LINES };
}
