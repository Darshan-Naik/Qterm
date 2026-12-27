import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { annotationLocation, annotationTarget, buildAnnotationsBrief, isSketchNote } from "./annotationBrief.ts";
import type { BrowserNote } from "./types.ts";

function makeNote(partial: Partial<BrowserNote> = {}): BrowserNote {
  return {
    id: "n1",
    tabId: "t1",
    projectId: "p1",
    pageUrl: "http://localhost:3000/settings?tab=billing",
    pageTitle: "Settings",
    comment: "Make the save button primary blue",
    element: {
      selector: "button.save-btn",
      label: "button.save-btn",
      text: "Save changes",
      html: '<button class="save-btn">Save changes</button>',
      styles: { color: "rgb(255, 255, 255)", "font-size": "13px" },
    },
    screenshotPath: "/tmp/qterm/shot-1.png",
    createdAt: 1700000000000,
    ...partial,
  };
}

describe("annotationBrief", () => {
  it("formats element and sketch targets cleanly", () => {
    const elNote = makeNote();
    assert.equal(isSketchNote(elNote), false);
    assert.equal(annotationTarget(elNote), "button.save-btn “Save changes”");
    assert.equal(annotationLocation(elNote), "localhost:3000/settings");

    const sketchNote = makeNote({
      comment: "",
      element: { selector: "", label: "Marked screenshot" },
      screenshotPath: "/tmp/qterm/sketch-1.png",
    });
    assert.equal(isSketchNote(sketchNote), true);
    assert.equal(annotationTarget(sketchNote), "Marked screenshot");
  });

  it("builds a combined brief with numbered sections and safe fences", () => {
    const elNote = makeNote({
      element: {
        selector: "#hero",
        label: "section#hero",
        text: "Code ```inline``` example",
        html: "<section id=\"hero\">Hello</section>",
        styles: { padding: "16px" },
      },
    });
    const sketchNote = makeNote({
      id: "n2",
      comment: "Align these two cards",
      element: { selector: "", label: "Marked screenshot" },
      screenshotPath: "/tmp/qterm/sketch-2.png",
    });

    const brief = buildAnnotationsBrief([elNote, sketchNote]);
    assert.match(brief, /^# Annotations on the UI from the user/);
    assert.match(brief, /## 1\. section#hero/);
    assert.match(brief, /- Selector: `#hero`/);
    assert.match(brief, /````\nCode ```inline``` example\n````/);
    assert.match(brief, /## 2\. Marked screenshot/);
    assert.match(brief, /Align these two cards/);
    assert.match(brief, /\/tmp\/qterm\/sketch-2\.png/);
    assert.doesNotMatch(brief, /- Component:|- Source:/);
  });

  it("says which component to change when the page did", () => {
    const base = makeNote();
    const note = makeNote({
      element: { ...base.element, component: "SaveButton < Toolbar < App", source: "/src/SaveButton.tsx:12" },
    });
    assert.equal(annotationTarget(note), "SaveButton “Save changes”");
    const brief = buildAnnotationsBrief([note]);
    assert.match(brief, /- Component: SaveButton < Toolbar < App\n- Source: \/src\/SaveButton\.tsx:12/);
  });
});
