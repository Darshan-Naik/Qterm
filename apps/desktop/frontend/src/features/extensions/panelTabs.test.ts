import { test } from "node:test";
import assert from "node:assert/strict";
import { closePanelTab, keepPanelTabs, openPanelTab, type PanelTabs } from "./panelTabs.ts";

const tab = (extensionId: string, panelId: string) => ({ extensionId, panelId, title: panelId, entry: "p.html" });

test("opens several and brings an open one to the front", () => {
  let s: PanelTabs = { tabs: [], active: null };
  s = openPanelTab(s, tab("a", "one"));
  s = openPanelTab(s, tab("b", "two"));
  s = openPanelTab(s, tab("a", "one"));
  assert.equal(s.tabs.length, 2);
  assert.equal(s.active, "a:one");
});

test("closing the front tab shows its neighbour", () => {
  let s: PanelTabs = { tabs: [tab("a", "1"), tab("a", "2"), tab("a", "3")], active: "a:2" };
  s = closePanelTab(s, "a:2");
  assert.equal(s.active, "a:3");
  s = closePanelTab(s, "a:3");
  assert.equal(s.active, "a:1");
  s = closePanelTab(s, "a:1");
  assert.deepEqual(s, { tabs: [], active: null });
});

test("drops tabs of switched-off extensions", () => {
  const s = keepPanelTabs({ tabs: [tab("a", "1"), tab("b", "2")], active: "b:2" }, new Set(["a"]));
  assert.deepEqual(s, { tabs: [tab("a", "1")], active: null });
});

test("a panel opened again keeps its params unless given new ones", () => {
  const first = openPanelTab({ tabs: [], active: null }, { ...tab("x", "a"), params: { id: 1 } });
  assert.deepEqual(openPanelTab(first, tab("x", "a")).tabs[0].params, { id: 1 });
  assert.deepEqual(openPanelTab(first, { ...tab("x", "a"), params: { id: 2 } }).tabs[0].params, { id: 2 });
});
