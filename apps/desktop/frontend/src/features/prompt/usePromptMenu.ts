import { checkoutFolder } from "@/lib/checkout";
import { useUI } from "@/store/ui";
import { useProjectFiles } from "./useProjectFiles";
import { usePromptItems } from "./usePromptItems";
import { usePromptMenuParts, type PromptBox, type PromptMenu } from "./usePromptMenuParts";
import { usePromptTyping } from "./usePromptTyping";

type PromptMenuOptions = PromptBox & {
  /** Whose files "@" offers: a project, or one of its worktrees (lib/checkout). None: only servers. */
  checkout?: string;
  /** Where the agent will run. Default: the checkout's folder. */
  folder?: string;
  /** Empty: the default agent. */
  adapterId?: string;
};

/** The menu every prompt box shares, so a skill can be picked wherever the user writes to an agent. */
export function usePromptMenu({ checkout, folder, adapterId = "", ...box }: PromptMenuOptions): PromptMenu {
  const enabled = box.enabled ?? true;
  const typing = usePromptTyping(box.value, enabled);
  const checkoutPath = useUI((s) => (checkout ? checkoutFolder(checkout, s.projects) : ""));
  const asking = typing.command !== undefined || typing.mention !== undefined;
  const listed = usePromptItems(adapterId, folder ?? checkoutPath, enabled, asking);
  const files = useProjectFiles(checkout, typing.mention !== undefined);
  return usePromptMenuParts({ ...box, typing, listed, files });
}
