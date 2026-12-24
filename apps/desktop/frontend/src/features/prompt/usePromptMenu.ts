import { useUI } from "@/store/ui";
import { useProjectFiles } from "./useProjectFiles";
import { usePromptItems } from "./usePromptItems";
import { usePromptMenuParts, type PromptBox, type PromptMenu } from "./usePromptMenuParts";
import { usePromptTyping } from "./usePromptTyping";

type PromptMenuOptions = PromptBox & {
  /** Whose files "@" offers. None: only servers. */
  projectId?: string;
  /** Where the agent will run. Default: the project's own folder. */
  folder?: string;
  /** Empty: the default agent. */
  adapterId?: string;
};

/** The menu every prompt box shares, so a skill can be picked wherever the user writes to an agent. */
export function usePromptMenu({ projectId, folder, adapterId = "", ...box }: PromptMenuOptions): PromptMenu {
  const enabled = box.enabled ?? true;
  const typing = usePromptTyping(box.value, enabled);
  const projectPath = useUI((s) => (projectId ? s.projects.find((p) => p.id === projectId)?.path || "" : ""));
  const asking = typing.command !== undefined || typing.mention !== undefined;
  const listed = usePromptItems(adapterId, folder ?? projectPath, enabled, asking);
  const files = useProjectFiles(projectId, typing.mention !== undefined);
  return usePromptMenuParts({ ...box, typing, listed, files });
}
