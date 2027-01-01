// The calls the engine answers, by the path the page knows them by.
export * from "@bindings/qterm/app.js";
// Where a phone keeps what it has open, which isn't the engine.
export { GetLayout, SaveActiveScope, SaveLayout, SetFocusedSession } from "@/lib/phoneLayout";
