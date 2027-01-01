import {
  Bot,
  FileText,
  Folder,
  GitPullRequest,
  MessageSquare,
  MessageSquareQuote,
  Plug,
  Sparkles,
  SquareSlash,
  type LucideIcon,
} from "lucide-react";
import type { PromptTokenKind } from "./tokens";

/** How each kind of tag looks, in the menu and as a chip: its icon, what it is called, and the colour of its words. */
export const CHIP_LOOK: Record<PromptTokenKind, { Icon: LucideIcon; name: string; tone: string }> = {
  skill: { Icon: Sparkles, name: "Skill", tone: "text-primary" },
  command: { Icon: SquareSlash, name: "Command", tone: "text-primary" },
  mcp: { Icon: Plug, name: "MCP", tone: "text-status-success" },
  session: { Icon: MessageSquare, name: "Session", tone: "text-primary" },
  project: { Icon: Folder, name: "Project", tone: "text-primary" },
  agent: { Icon: Bot, name: "Agent", tone: "text-primary" },
  pr: { Icon: GitPullRequest, name: "PR", tone: "text-primary" },
  file: { Icon: FileText, name: "File", tone: "text-primary" },
  comment: { Icon: MessageSquareQuote, name: "Comment", tone: "text-status-waiting" },
};
