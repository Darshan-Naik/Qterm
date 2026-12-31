import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { formatClock, formatTime } from "./formatTime.ts";

describe("formatTime", () => {
  const afternoon = new Date(2026, 4, 3, 15, 7);

  it("is a 12-hour clock in any locale", () => {
    assert.equal(formatClock(afternoon), "3:07 PM");
    assert.equal(formatTime(afternoon, new Date(2026, 4, 3, 9, 0).getTime()), "3:07 PM");
  });

  it("puts the day before a time on another one", () => {
    assert.match(formatTime(afternoon, new Date(2026, 4, 9).getTime()), /, 3:07 PM$/);
  });
});
