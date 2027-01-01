import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import { SMALL_WINDOWS } from "../../build/smallWindows.ts";

// The build refuses a small window that loads the editor or the terminal. This
// says so sooner, and names the imports that lead there.

const SRC = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const HEAVY = /^(monaco-editor|@xterm\/)/;
// Static imports and re-exports, but not type-only ones: those leave nothing behind.
const IMPORT = /^\s*(?:import|export)\s+(?!type\b)(?:[^'";]*?\sfrom\s+)?["']([^"']+)["']/gm;

function fileOf(from: string, spec: string): string | null {
  const base = spec.startsWith("@/") ? join(SRC, spec.slice(2)) : spec.startsWith(".") ? resolve(dirname(from), spec) : null;
  if (!base) return null;
  return [base, `${base}.ts`, `${base}.tsx`, join(base, "index.ts"), join(base, "index.tsx")].find((path) => /\.tsx?$/.test(path) && existsSync(path)) ?? null;
}

const importsOf = new Map<string, { heavy?: string; files: string[] }>();
function read(file: string) {
  let found = importsOf.get(file);
  if (!found) {
    found = { files: [] };
    for (const [, spec] of readFileSync(file, "utf8").matchAll(IMPORT)) {
      if (HEAVY.test(spec)) found.heavy = spec;
      const next = fileOf(file, spec);
      if (next) found.files.push(next);
    }
    importsOf.set(file, found);
  }
  return found;
}

function trailToHeavy(start: string): string | null {
  const cameFrom = new Map<string, string | null>([[start, null]]);
  for (const file of cameFrom.keys()) {
    const { heavy, files } = read(file);
    if (heavy) {
      const path = [heavy];
      for (let at: string | null = file; at; at = cameFrom.get(at) ?? null) path.unshift(at.slice(SRC.length + 1));
      return path.join(" > ");
    }
    for (const next of files) if (!cameFrom.has(next)) cameFrom.set(next, file);
  }
  return null;
}

it("small windows load neither the editor nor the terminal", () => {
  for (const surface of SMALL_WINDOWS) {
    const file = join(SRC, surface.replace(/^src\//, ""));
    assert.ok(existsSync(file), `${surface} is gone: update SMALL_WINDOWS in build/smallWindows.ts`);
    assert.equal(trailToHeavy(file), null);
  }
});
