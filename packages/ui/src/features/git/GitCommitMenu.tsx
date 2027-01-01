import type { ReactNode } from "react";
import {
  ArrowUpFromLine,
  Copy,
  GitBranchPlus,
  GitCommitHorizontal,
  GitPullRequestArrow,
  RotateCcw,
  Tag,
  Undo2,
} from "lucide-react";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
import {
  checkoutCommit,
  cherryPickCommit,
  copyCommitText,
  createBranchAt,
  createTagAt,
  pushTag,
  revertCommit,
  undoLastCommit,
} from "./commitActions";
import type { GitGraphCommit } from "./types";

export function GitCommitMenu({
  path,
  commit,
  isHead,
  canUndo,
  children,
}: {
  path: string;
  commit: GitGraphCommit;
  isHead: boolean;
  /** HEAD, unpushed, not a merge. */
  canUndo: boolean;
  children: ReactNode;
}) {
  const tags = commit.refs.filter((r) => r.kind === "tag");
  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>{children}</ContextMenuTrigger>
      <ContextMenuContent className="min-w-[13rem]">
        <ContextMenuItem onClick={() => copyCommitText(commit.hash, "Commit hash")}>
          <Copy className="size-3.5 opacity-70" />
          Copy hash
        </ContextMenuItem>
        <ContextMenuItem onClick={() => copyCommitText(commit.subject, "Commit message")}>
          <Copy className="size-3.5 opacity-70" />
          Copy message
        </ContextMenuItem>
        <ContextMenuSeparator />
        {!isHead ? (
          <ContextMenuItem onClick={() => void checkoutCommit(path, commit)}>
            <GitCommitHorizontal className="size-3.5 opacity-70" />
            Check out (detached)
          </ContextMenuItem>
        ) : null}
        <ContextMenuItem onClick={() => void createBranchAt(path, commit)}>
          <GitBranchPlus className="size-3.5 opacity-70" />
          Create branch here
        </ContextMenuItem>
        <ContextMenuItem onClick={() => void createTagAt(path, commit)}>
          <Tag className="size-3.5 opacity-70" />
          Create tag here
        </ContextMenuItem>
        {tags.map((t) => (
          <ContextMenuItem key={t.name} onClick={() => void pushTag(path, t.name)}>
            <ArrowUpFromLine className="size-3.5 opacity-70" />
            <span className="truncate">Push tag {t.name}</span>
          </ContextMenuItem>
        ))}
        <ContextMenuSeparator />
        {!isHead ? (
          <ContextMenuItem onClick={() => void cherryPickCommit(path, commit)}>
            <GitPullRequestArrow className="size-3.5 opacity-70" />
            Cherry-pick
          </ContextMenuItem>
        ) : null}
        <ContextMenuItem onClick={() => void revertCommit(path, commit)}>
          <RotateCcw className="size-3.5 opacity-70" />
          Revert
        </ContextMenuItem>
        {canUndo ? (
          <ContextMenuItem onClick={() => void undoLastCommit(path, commit)}>
            <Undo2 className="size-3.5 opacity-70" />
            Undo last commit
          </ContextMenuItem>
        ) : null}
      </ContextMenuContent>
    </ContextMenu>
  );
}
