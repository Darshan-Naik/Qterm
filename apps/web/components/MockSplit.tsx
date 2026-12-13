import { MockPane } from "./MockPane";

/** Hero main surface: chat steering beside a live terminal. */
export function MockSplit({ agent }: { agent: "thinking" | "input" }) {
  return (
    <div className="grid min-w-0 flex-1 grid-cols-1 sm:grid-cols-2">
      <MockPane
        title="chat"
        agent="agent"
        branch="main"
        needsInput={agent === "input"}
        reveal
        lines={[
          { text: "You", tone: "muted" },
          { text: "Quiet the empty state on first open.", tone: "fg" },
          { text: "Agent", tone: "muted" },
          { text: "Inspecting the working tree.", tone: "dim" },
          { text: "On branch main. Working tree is clean.", tone: "fg" },
        ]}
        working={agent === "thinking"}
        prompt={agent === "input" ? { action: "Edit", path: "src/app/empty-state.tsx" } : undefined}
      />
      <MockPane
        title="shell"
        branch="main"
        active
        lines={[
          { text: "~/acme % git status", tone: "muted" },
          { text: "On branch main", tone: "fg" },
          { text: "nothing to commit, working tree clean", tone: "fg" },
        ]}
        caret
      />
    </div>
  );
}
