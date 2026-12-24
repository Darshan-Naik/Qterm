import { useState } from "react";
import { readDeviceJSON, writeDeviceJSON } from "@/lib/deviceStore";

// Whether each bot's schedules and workers are unfolded in the sidebar. A
// per-device preference; a bot the user never folded or opened goes by the
// caller's default.

const KEY = "qterm.sidebar.botWorkersOpen";

function load(): Record<string, boolean> {
  const stored = readDeviceJSON<unknown>(KEY, null);
  // Once a list of the open ones.
  if (Array.isArray(stored)) return Object.fromEntries(stored.map((id) => [String(id), true]));
  if (!stored || typeof stored !== "object") return {};
  return Object.fromEntries(Object.entries(stored).filter(([, open]) => typeof open === "boolean"));
}

export function useBotUnfolded(botId: string, byDefault: boolean): [boolean, () => void] {
  const [chosen, setChosen] = useState<boolean | undefined>(() => load()[botId]);
  const open = chosen ?? byDefault;
  const toggle = () => {
    writeDeviceJSON(KEY, { ...load(), [botId]: !open });
    setChosen(!open);
  };
  return [open, toggle];
}
