import { asRecord } from "./toolInput.ts";
import type { ChatItem } from "./types.ts";

// The app's own tools as steps in a chat: in plain words, what was done and to
// what. They come under the name of the server that carries them, which says
// nothing to anyone.

/** First word of a tool's name: while it runs, and once it has. */
const VERBS: Record<string, [string, string]> = {
  add: ["Adding", "Added"],
  archive: ["Archiving", "Archived"],
  ask: ["Asking", "Asked"],
  attach: ["Attaching", "Attached"],
  cancel: ["Cancelling", "Cancelled"],
  close: ["Closing", "Closed"],
  create: ["Creating", "Created"],
  delegate: ["Delegating", "Delegated"],
  delete: ["Deleting", "Deleted"],
  find: ["Finding", "Found"],
  follow: ["Following", "Followed"],
  get: ["Checking", "Checked"],
  interrupt: ["Interrupting", "Interrupted"],
  list: ["Checking", "Checked"],
  manage: ["Managing", "Managed"],
  move: ["Moving", "Moved"],
  notify: ["Notifying", "Notified"],
  pin: ["Pinning", "Pinned"],
  read: ["Reading", "Read"],
  reassign: ["Reassigning", "Reassigned"],
  reconnect: ["Reconnecting", "Reconnected"],
  remove: ["Removing", "Removed"],
  rename: ["Renaming", "Renamed"],
  reopen: ["Reopening", "Reopened"],
  run: ["Running", "Ran"],
  send: ["Sending", "Sent"],
  spawn: ["Starting", "Started"],
  suggest: ["Suggesting", "Suggested"],
  switch: ["Switching", "Switched"],
  unfollow: ["Unfollowing", "Unfollowed"],
  update: ["Updating", "Updated"],
  wait: ["Waiting for", "Waited for"],
  write: ["Writing", "Wrote"],
};

/** Where the name's own words would read oddly. */
const PHRASES: Record<string, [string, string]> = {
  become_orchestrator: ["Becoming an orchestrator", "Became an orchestrator"],
  browser_click: ["Clicking in the browser", "Clicked in the browser"],
  browser_console: ["Reading the page’s console", "Read the page’s console"],
  browser_eval: ["Running a script in the page", "Ran a script in the page"],
  browser_focus_tab: ["Going to a browser tab", "Went to a browser tab"],
  browser_get_annotations: ["Reading your notes on the page", "Read your notes on the page"],
  browser_list_tabs: ["Checking browser tabs", "Checked browser tabs"],
  browser_navigate: ["Going to a page", "Went to a page"],
  browser_network: ["Reading the page’s requests", "Read the page’s requests"],
  browser_open: ["Opening a page", "Opened a page"],
  browser_press_key: ["Pressing a key in the browser", "Pressed a key in the browser"],
  browser_read_page: ["Reading the page", "Read the page"],
  browser_screenshot: ["Taking a picture of the page", "Took a picture of the page"],
  browser_set_device: ["Resizing the page", "Resized the page"],
  browser_snapshot: ["Looking at the page", "Looked at the page"],
  browser_type: ["Typing in the browser", "Typed in the browser"],
  browser_wait: ["Waiting for the page", "Waited for the page"],
  chat_mcp_servers: ["Checking MCP servers", "Checked MCP servers"],
  computer_click: ["Clicking", "Clicked"],
  computer_drag: ["Dragging", "Dragged"],
  computer_get_state: ["Looking at an app", "Looked at an app"],
  computer_key: ["Pressing keys", "Pressed keys"],
  computer_list_apps: ["Checking open apps", "Checked open apps"],
  computer_open_app: ["Opening an app", "Opened an app"],
  computer_scroll: ["Scrolling", "Scrolled"],
  computer_set_value: ["Filling in a field", "Filled in a field"],
  computer_type: ["Typing", "Typed"],
  computer_wait: ["Waiting for an app", "Waited for an app"],
  doodle_preview: ["Trying a doodle", "Tried a doodle"],
  find_past_sessions: ["Searching past sessions", "Searched past sessions"],
  get_session_status: ["Checking a session", "Checked a session"],
  job_ask: ["Asking about its job", "Asked about its job"],
  job_report: ["Reporting on its job", "Reported on its job"],
  list_followed: ["Checking followed sessions", "Checked followed sessions"],
  list_mcp_status: ["Checking MCP servers", "Checked MCP servers"],
  notify_user: ["Notifying you", "Notified you"],
  read_session_output: ["Reading a session", "Read a session"],
  reconnect_mcp: ["Reconnecting an MCP server", "Reconnected an MCP server"],
  spawn_session: ["Starting a session", "Started a session"],
};

/** What an orchestrator's or a session's own state change is called. */
const ACTIONS: Record<string, [string, string]> = {
  pause: ["Pausing", "Paused"],
  resume: ["Resuming", "Resumed"],
  cancel: ["Cancelling", "Cancelled"],
  archive: ["Archiving", "Archived"],
  restore: ["Restoring", "Restored"],
};

/** Words for one of the app's tools; null leaves it to the tool's own name. */
export function ownToolWords(tool: string, input: unknown, running: boolean): string | null {
  const at = running ? 0 : 1;
  const args = asRecord(input);
  if (tool === "manage_orchestrator" && typeof args.action === "string" && ACTIONS[args.action]) {
    return `${ACTIONS[args.action][at]} orchestrator`;
  }
  if (tool === "pin_session" && args.pinned === false) return `${["Unpinning", "Unpinned"][at]} session`;
  if (PHRASES[tool]) return PHRASES[tool][at];
  const [first, ...rest] = tool.split("_");
  const verb = VERBS[first];
  return verb ? [verb[at], ...rest].join(" ") : null;
}

const textOf = (value: unknown): string => (typeof value === "string" ? value.trim() : "");
const lastPart = (path: string): string => path.split("/").filter(Boolean).pop() ?? path;

/** Names of what a call can point at by id. */
export type OwnToolNames = (id: string) => string | undefined;

const SAID = ["title", "name", "branch", "url", "app", "path", "query"];
const IDS = ["sessionId", "taskId", "projectId", "orchestratorId", "terminalId", "scheduleId"];
const ANSWERED = ["archived", "removed", "title", "name", "branch"];

/**
 * What it was done to, by name. What the call says of itself comes first, then
 * what the app calls it, then the answer: a thing just removed is only there.
 */
export function ownToolTarget(item: Pick<ChatItem, "input" | "result">, nameOf: OwnToolNames): string {
  const input = asRecord(item.input);
  for (const key of SAID) {
    const said = textOf(input[key]);
    if (said) return key === "path" ? lastPart(said) : said;
  }
  for (const key of IDS) {
    const id = textOf(input[key]);
    const name = id && nameOf(id);
    if (name) return name;
  }
  let answer: Record<string, unknown> = {};
  try {
    answer = asRecord(JSON.parse(item.result ?? ""));
  } catch {
    // Not every answer is JSON, and a long one is cut.
  }
  for (const key of ANSWERED) {
    const said = textOf(answer[key]);
    if (said) return said.startsWith("/") ? lastPart(said) : said;
  }
  return "";
}
