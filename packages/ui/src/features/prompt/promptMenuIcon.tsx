import { FileIcon } from "@/features/files/FileIcon";
import { PRStateIcon } from "@/features/pull-request/PRStateIcon";
import type { PRState } from "@/features/pull-request/types";
import { AgentIcon } from "@/features/sidebar/AgentIcon";
import type { PromptMenuItem } from "./promptMenuItems";

/** A row's icon where it has one of its own; null leaves it its kind's. */
export function promptMenuIcon({ kind, iconOf }: PromptMenuItem) {
  if (!iconOf) return null;
  if (kind === "file") return <FileIcon path={iconOf} />;
  if (kind === "agent") return <AgentIcon agent={iconOf} className="size-3.5" />;
  if (kind === "pr") return <PRStateIcon state={iconOf as PRState} className="size-3.5" />;
  return null;
}
