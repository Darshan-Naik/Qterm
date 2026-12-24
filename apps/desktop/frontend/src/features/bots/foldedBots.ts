import { useState } from "react";

// Whether each bot's schedules and workers are unfolded in the sidebar. A
// per-device preference; a bot the user never folded or opened goes by the
// caller's default.

const KEY = "qterm.sidebar.botWorkersOpen";

function load(): Record<string, boolean> {
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(KEY) ?? "{}");
    // Once a list of the open ones.
    if (Array.isArray(parsed)) {
      return Object.fromEntries(parsed.filter((id) => typeof id === "string").map((id) => [id, true]));
    }
    if (!parsed || typeof parsed !== "object") return {};
    return Object.fromEntries(Object.entries(parsed).filter(([, open]) => typeof open === "boolean"));
  } catch {
    return {};
  }
}

export function useBotUnfolded(botId: string, byDefault: boolean): [boolean, () => void] {
  const [chosen, setChosen] = useState<boolean | undefined>(() => load()[botId]);
  const open = chosen ?? byDefault;
  const toggle = () => {
    try {
      window.localStorage.setItem(KEY, JSON.stringify({ ...load(), [botId]: !open }));
    } catch {
      // Remembered for this visit only.
    }
    setChosen(!open);
  };
  return [open, toggle];
}
