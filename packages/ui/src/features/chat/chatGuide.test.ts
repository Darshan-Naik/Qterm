import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { parseChartSpec } from "./chatChart.ts";
import { renderDiagram } from "./chatDiagram.ts";
import { embedOf } from "./embeds.ts";

// What agents are told a reply can hold is written in Go; this holds what
// draws it to the same.
const guide = readFileSync(new URL("../../../../../apps/desktop/internal/chat/view_guide.go", import.meta.url), "utf8");

test("the guide's own chart is one that can be drawn", () => {
  const example = /\{"type":.*\}\]\}/.exec(guide)?.[0];
  assert.ok(example, "the guide has an example");
  const spec = parseChartSpec(example);
  assert.equal(spec?.type, "line");
  assert.equal(spec?.series.length, 2);
  assert.equal(spec?.unit, "ms");
});

test("every chart type the guide names is drawn", () => {
  for (const type of ["bar", "line", "area"]) {
    assert.ok(guide.includes(`"${type}"`), `the guide names ${type}`);
    const spec = parseChartSpec(JSON.stringify({ type, x: ["a", "b"], series: [{ name: "s", data: [1, null] }] }));
    assert.equal(spec?.type, type);
  }
  const stacked = parseChartSpec(
    JSON.stringify({ type: "bar", stacked: true, x: ["a"], series: [{ name: "s", data: [1] }, { name: "t", data: [2] }] })
  );
  assert.equal(stacked?.stacked, true);
});

const DIAGRAMS: Record<string, string> = {
  "a flow": "flowchart LR\n  A[Start] -->|yes| B{Ready?}\n  subgraph Later\n    B --> C((End))\n  end",
  "a sequence": "sequenceDiagram\n  participant A\n  A->>+B: ask\n  alt ok\n    B-->>-A: reply\n  end\n  Note over A,B: done",
  "a state machine": "stateDiagram-v2\n  [*] --> Idle\n  state Busy {\n    One --> Two\n  }\n  Idle --> Busy",
  classes: "classDiagram\n  Animal <|-- Duck\n  class Duck{\n    +swim() void\n  }",
  "an entity relationship": "erDiagram\n  USER ||--o{ ORDER : places\n  ORDER {\n    int id PK\n  }",
};

test("every diagram the guide names is drawn", async () => {
  for (const [name, source] of Object.entries(DIAGRAMS)) {
    assert.ok(guide.includes(name), `the guide names ${name}`);
    assert.match(await renderDiagram(source), /^<svg/, name);
  }
  // Others agents reach for on their own.
  for (const source of ["pie\n  \"a\" : 3", "gantt\n  section s\n  T :a1, 2026-01-01, 3d", "mindmap\n  root\n    leaf"]) {
    assert.match(await renderDiagram(source), /^<svg/);
  }
  await assert.rejects(renderDiagram("not a diagram"));
});

test("the file kinds the guide names are shown", () => {
  assert.match(guide, /image, video or audio file/);
  for (const [path, kind] of [["/a.png", "image"], ["/a b.mp4", "video"], ["/a.mp3", "audio"]]) {
    assert.equal(embedOf(path).kind, kind);
  }
});
