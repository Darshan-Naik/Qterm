import { useState } from "react";
import { GitWorktreePicker } from "@/features/git";
import { isUnbound } from "@/lib/sessions";
import { uiStore, useUI } from "@/store/ui";
import { CreateProjectGroup } from "../../../wailsjs/go/main/App";
import { moveProjectToGroup } from "./ProjectGroupMenu";
import { ProjectGroupDialog } from "./ProjectGroupDialog";
import { ProjectMenuItems } from "./ProjectMenuItems";
import { SharedRowMenu } from "./SharedRowMenu";

type Asked = { what: "worktree" | "group"; projectId: string };

/** The one menu of the project rows and the rail's tiles, and the dialogs it leads to. */
export function ProjectListMenu() {
  const projects = useUI((s) => s.projects);
  const [asked, setAsked] = useState<Asked | null>(null);
  const [open, setOpen] = useState(false);
  const project = projects.find((p) => p.id === asked?.projectId);
  const ask = (next: Asked) => {
    setAsked(next);
    setOpen(true);
  };

  return (
    <>
      <SharedRowMenu kind="project" gone={(id) => !isUnbound(id) && !projects.some((p) => p.id === id)}>
        {(id) =>
          id ? (
            <ProjectMenuItems
              projectId={id}
              onNewWorktree={() => ask({ what: "worktree", projectId: id })}
              onNewGroup={() => ask({ what: "group", projectId: id })}
            />
          ) : null
        }
      </SharedRowMenu>
      {project && asked?.what === "worktree" ? (
        <GitWorktreePicker open={open} onOpenChange={setOpen} projectId={project.id} path={project.path} />
      ) : null}
      {project ? (
        <ProjectGroupDialog
          open={open && asked?.what === "group"}
          title="New project group"
          description={`“${project.name}” moves into it.`}
          submitLabel="Create"
          onOpenChange={setOpen}
          onSubmit={async (name) => {
            const group = await CreateProjectGroup(name);
            uiStore.set((s) => ({ projectGroups: [...s.projectGroups, group] }));
            await moveProjectToGroup(project.id, group.id);
          }}
        />
      ) : null}
    </>
  );
}
