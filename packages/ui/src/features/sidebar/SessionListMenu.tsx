import { useRef } from "react";
import { requestSessionRename } from "@/features/panes/PaneTitle";
import { refreshHistoryAgents } from "@/lib/sessionHistoryDelete";
import { uiStore, useUI } from "@/store/ui";
import { SelectedSessionsItems } from "./SelectedSessionsItems";
import { SessionMenuItems } from "./SessionMenuItems";
import { SharedRowMenu } from "./SharedRowMenu";

/** The menu of the session rows: about the row, or everything selected when it is part of that. */
export function SessionListMenu() {
  const sessions = useUI((s) => s.sessions);
  const selection = useUI((s) => s.selection);
  const rename = useRef("");
  return (
    <SharedRowMenu
      kind="session"
      gone={(id) => !sessions.some((s) => s.id === id)}
      onClosed={() => {
        // The name becomes a field once the menu has let go of the focus.
        if (rename.current) requestSessionRename(rename.current);
        rename.current = "";
      }}
    >
      {(id) => {
        const session = sessions.find((s) => s.id === id);
        if (!session) return null;
        if (selection.scope === "live" && selection.ids.length > 1 && selection.ids.includes(id)) {
          return <SelectedSessionsItems />;
        }
        return (
          <SessionMenuItems
            session={session}
            onRename={() => {
              rename.current = id;
            }}
          />
        );
      }}
    </SharedRowMenu>
  );
}

// Read once as the sidebar starts, and again as sessions of another agent arrive.
uiStore.subscribe((s, prev) => {
  if (s.sessions.length > prev.sessions.length) void refreshHistoryAgents();
});
