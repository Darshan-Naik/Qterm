import { useEffect, useState } from "react";
import { Segmented, type SegmentedOption } from "@/components/ui/segmented";
import { errorMessage } from "@/lib/errorMessage";
import { ChatMcpSetToolPermission, ChatMcpTools } from "./api";
import type { ChatMcpTool, McpToolPermission } from "./types";

type Props = {
  sessionId: string;
  server: string;
};

/** With none of them on, the chat's own mode decides. */
const CHOICES: readonly SegmentedOption<McpToolPermission>[] = [
  { value: "allow", label: "Allow", hint: "Never asks" },
  { value: "ask", label: "Ask", hint: "Asks each time" },
  { value: "blocked", label: "Block", hint: "Can’t be used" },
];

/** One live server's tools, each with what the agent may do with it in this project. */
export function ConnectorTools({ sessionId, server }: Props) {
  const [tools, setTools] = useState<ChatMcpTool[] | null | undefined>(undefined);
  const [error, setError] = useState("");

  useEffect(() => {
    let live = true;
    ChatMcpTools(sessionId, server)
      .then((list) => {
        if (live) setTools(list);
      })
      .catch(() => {
        if (live) setTools(null);
      });
    return () => {
      live = false;
    };
  }, [sessionId, server]);

  const choose = async (tool: string, permission: McpToolPermission) => {
    const before = tools;
    setError("");
    setTools((list) => list?.map((t) => (t.name === tool ? { ...t, permission } : t)) ?? list);
    try {
      await ChatMcpSetToolPermission(sessionId, server, tool, permission);
    } catch (e) {
      setTools(before);
      setError(errorMessage(e, "Couldn't save that"));
    }
  };

  if (tools === undefined) return <p className="text-meta text-muted-foreground">Loading tools…</p>;
  if (!tools) return <p className="text-meta text-muted-foreground">This agent can't list its tools.</p>;
  if (tools.length === 0) return <p className="text-meta text-muted-foreground">No tools.</p>;

  return (
    <div className="space-y-1">
      {error ? <p className="text-meta text-destructive">{error}</p> : null}
      <ul className="space-y-1">
        {tools.map((t) => (
          <li key={t.name} className="flex items-center justify-between gap-2">
            <span className="min-w-0 truncate text-meta text-sidebar-foreground" title={t.description || t.name}>
              {t.name}
            </span>
            <Segmented
              label={`What the agent may do with ${t.name}`}
              value={t.permission || null}
              options={CHOICES}
              onChange={(permission) => void choose(t.name, permission)}
              onClear={() => void choose(t.name, "")}
            />
          </li>
        ))}
      </ul>
    </div>
  );
}
