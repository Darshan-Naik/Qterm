import type { ReactNode } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { McpServerDraft } from "@/features/mcp";
import { AgentToolRow, type AgentToolItem } from "./AgentToolRow";
import { canChangeMcp, editMcpDraft, type ToolsCaps } from "./agentToolsModel";

type AgentToolsMcpTabProps = {
  caps: ToolsCaps;
  rows: AgentToolItem[];
  busy: boolean;
  onAdd: () => void;
  onBrowse: () => void;
  onInstallPackage: () => void;
  onEdit: (draft: McpServerDraft) => void;
  onRemove: (tool: AgentToolItem) => void;
  /** What the CLI says of its servers right now, below the list. */
  children?: ReactNode;
};

/** The MCP servers in an agent's own configuration. */
export function AgentToolsMcpTab({
  caps,
  rows,
  busy,
  onAdd,
  onBrowse,
  onInstallPackage,
  onEdit,
  onRemove,
  children,
}: AgentToolsMcpTabProps) {
  const canAdd = !!caps.mcpScopes?.length;
  return (
    <div>
      {canAdd ? (
        <div className="flex flex-wrap items-center gap-2 border-b border-border/40 px-5 py-3">
          <Button size="md" variant="secondary" disabled={busy} onClick={onAdd}>
            <Plus className="size-3.5" />
            Add custom server
          </Button>
          <Button size="md" variant="secondary" disabled={busy} onClick={onBrowse}>
            Browse directory
          </Button>
          <Button
            size="md"
            variant="ghost"
            className="text-muted-foreground"
            disabled={busy}
            onClick={onInstallPackage}
          >
            Install .mcpb
          </Button>
        </div>
      ) : null}
      {rows.length === 0 ? (
        <p className="px-5 py-10 text-[12.5px] text-muted-foreground">No MCP servers yet.</p>
      ) : (
        <div className="divide-y divide-border/40">
          {rows.map((tool) => {
            const draft = editMcpDraft(tool, caps);
            return (
              <AgentToolRow
                key={`${tool.scope || "user"}:${tool.id}`}
                tool={tool}
                canUninstall={canChangeMcp(tool, caps)}
                busy={busy}
                onEdit={draft ? () => onEdit(draft) : undefined}
                onUninstall={() => onRemove(tool)}
              />
            );
          })}
        </div>
      )}
      {children}
    </div>
  );
}
