import { useEffect, useState } from "react";
import { NativeSelect } from "@/components/ui/native-select";
import { errorMessage } from "@/lib/errorMessage";
import { ChatMcpSetToolPermission, ChatMcpTools } from "./api";
import type { ChatMcpTool, McpToolPermission } from "./types";

type Props = {
  sessionId: string;
  server: string;
};

const CHOICES: Array<{ value: McpToolPermission; label: string }> = [
  { value: "", label: "Default" },
  { value: "allow", label: "Allow" },
  { value: "ask", label: "Ask" },
  { value: "blocked", label: "Block" },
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

  if (tools === undefined) return <p className="text-[10.5px] text-muted-foreground">Loading tools…</p>;
  if (!tools) return <p className="text-[10.5px] text-muted-foreground">This agent can't list its tools.</p>;
  if (tools.length === 0) return <p className="text-[10.5px] text-muted-foreground">No tools.</p>;

  return (
    <div className="space-y-1">
      {error ? <p className="text-[10.5px] text-destructive">{error}</p> : null}
      <ul className="space-y-1">
        {tools.map((t) => (
          <li key={t.name} className="flex items-center justify-between gap-2">
            <span className="min-w-0 truncate text-[11px] text-sidebar-foreground" title={t.description || t.name}>
              {t.name}
            </span>
            <NativeSelect
              controlSize="sm"
              wrapperClassName="w-[92px] shrink-0"
              className="h-6 pl-2 pr-6 text-[11px]"
              value={t.permission || ""}
              aria-label={`What the agent may do with ${t.name}`}
              onChange={(e) => void choose(t.name, e.target.value as McpToolPermission)}
            >
              {CHOICES.map((c) => (
                <option key={c.value || "default"} value={c.value}>
                  {c.label}
                </option>
              ))}
            </NativeSelect>
          </li>
        ))}
      </ul>
    </div>
  );
}
