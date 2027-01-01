import { FolderMinus, FolderPlus, Layers, Plus } from "lucide-react";
import {
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
} from "@/components/ui/context-menu";
import { uiStore, useUI } from "@/store/ui";
import { MoveProjectToGroup } from "../../../wailsjs/go/main/App";

export async function moveProjectToGroup(projectId: string, groupId: string) {
  await MoveProjectToGroup(projectId, groupId);
  uiStore.set((s) => ({
    projects: s.projects.map((p) => (p.id === projectId ? { ...p, groupId: groupId || undefined } : p)),
  }));
}

export function ProjectGroupMenu({
  projectId,
  groupId,
  onNewGroup,
}: {
  projectId: string;
  groupId?: string;
  onNewGroup: () => void;
}) {
  const all = useUI((s) => s.projectGroups);
  const groups = all.filter((g) => !g.machine);
  return (
    <ContextMenuSub>
      <ContextMenuSubTrigger>
        <FolderPlus className="size-3.5" />
        Move to group
      </ContextMenuSubTrigger>
      <ContextMenuSubContent className="min-w-[11rem]">
        {groupId ? (
          <ContextMenuItem onClick={() => void moveProjectToGroup(projectId, "")}>
            <FolderMinus className="size-3.5" />
            Remove from group
          </ContextMenuItem>
        ) : null}
        {groups.map((g) => (
          <ContextMenuItem
            key={g.id}
            disabled={g.id === groupId}
            onClick={() => void moveProjectToGroup(projectId, g.id)}
          >
            <Layers className="size-3.5" />
            <span className="truncate">{g.name}</span>
          </ContextMenuItem>
        ))}
        {groups.length > 0 || groupId ? <ContextMenuSeparator /> : null}
        <ContextMenuItem onSelect={onNewGroup}>
          <Plus className="size-3.5" />
          New group
        </ContextMenuItem>
      </ContextMenuSubContent>
    </ContextMenuSub>
  );
}
