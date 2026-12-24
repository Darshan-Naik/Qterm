import { useState } from "react";
import { toast } from "sonner";
import {
  ArrowDown,
  ArrowDownToLine,
  ArrowUp,
  ArrowUpFromLine,
  DownloadCloud,
  GitBranch,
  Loader2,
  PanelRight,
} from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import { BarMenuTrigger, useBarPlacement } from "@/components/bar-item";
import { useExclusiveMenu } from "@/hooks/useExclusiveMenu";
import { invalidateGit, useGitSnapshot, useGitStatus } from "@/queries";
import { branchChanged } from "@/features/pull-request/queries";
import { cn } from "@/lib/utils";
import { GitFetch, GitPull, GitPush } from "../../../wailsjs/go/main/App";
import { BranchPickerMenu } from "./BranchPickerMenu";
import { asSnapshot, asStatus, trackingLabel } from "./types";
import { openGitToolkitAt } from "./gitScope";

type RemoteOp = "push" | "pull" | "fetch";

const opLabels: Record<RemoteOp, string> = { fetch: "Fetch", pull: "Pull", push: "Push" };

export function BranchBadge({
  projectId,
  path,
  paneId = null,
  className,
}: {
  projectId: string;
  path: string;
  paneId?: string | null;
  className?: string;
}) {
  const { data, refetch } = useGitStatus(path);
  const git = asStatus(data);
  const [open, setOpen] = useExclusiveMenu("bar-branch");
  const { side, align } = useBarPlacement();
  const [activeOp, setActiveOp] = useState<RemoteOp | null>(null);
  const { data: snapData, refetch: refetchSnap } = useGitSnapshot(path, open);
  const snap = asSnapshot(snapData);

  if (!git?.isRepo || !git.branch) return null;

  const runRemoteOp = async (op: RemoteOp) => {
    setActiveOp(op);
    try {
      const fn = op === "fetch" ? GitFetch : op === "pull" ? GitPull : GitPush;
      const r = (await fn(path)) as { ok?: boolean; stderr?: string } | undefined;
      if (r && r.ok === false) {
        toast.error(r.stderr || `${opLabels[op]} failed`);
        return;
      }
      invalidateGit(path);
      if (op === "push") void branchChanged(path);
      await refetch();
      void refetchSnap();
      toast.message(`${opLabels[op]} complete`);
    } catch (err) {
      toast.error(String((err as { message?: string })?.message || err || `${opLabels[op]} failed`));
    } finally {
      setActiveOp(null);
    }
  };

  const track = trackingLabel(git.ahead, git.behind);
  const upstream = snap?.upstream ?? (data as { upstream?: string } | undefined)?.upstream;
  const hasUpstream = upstream !== undefined ? Boolean(upstream) : git.ahead > 0 || git.behind > 0;

  return (
    <DropdownMenu modal={false} open={open} onOpenChange={setOpen}>
      <BarMenuTrigger
        open={open}
        onOpenChange={setOpen}
        aria-label="Switch branch"
        title={git.branch}
        className={cn(
          "flex h-6 max-w-[11rem] items-center gap-1 rounded-md px-2 text-[11px] text-muted-foreground",
          "titlebar-no-drag transition-colors hover:bg-accent hover:text-accent-foreground",
          "data-[state=open]:bg-accent data-[state=open]:text-accent-foreground",
          className
        )}
      >
        {activeOp ? (
          <Loader2 className="size-3 shrink-0 animate-spin" />
        ) : (
          <GitBranch className="size-3 shrink-0 opacity-70" />
        )}
        <span className="truncate">{git.branch}</span>
        {git.ahead > 0 ? (
          <span className="flex items-center gap-0.5 text-[10px] tabular-nums opacity-80">
            <ArrowUp className="size-2.5" />
            {git.ahead}
          </span>
        ) : null}
        {git.behind > 0 ? (
          <span className="flex items-center gap-0.5 text-[10px] tabular-nums opacity-80">
            <ArrowDown className="size-2.5" />
            {git.behind}
          </span>
        ) : null}
        {git.dirty && !track ? (
          <span className="size-1.5 shrink-0 rounded-full bg-amber-400" />
        ) : null}
      </BarMenuTrigger>
      <DropdownMenuContent
        side={side}
        align={align}
        className="flex max-h-96 w-72 flex-col overflow-hidden"
        onCloseAutoFocus={(e) => e.preventDefault()}
      >
        <BranchPickerMenu
          path={path}
          open={open}
          onClose={() => setOpen(false)}
          onAfterCheckout={() => {
            void branchChanged(path);
            void refetch();
            void refetchSnap();
          }}
        />
        <DropdownMenuSeparator className="shrink-0" />
        <DropdownMenuItem
          onClick={() => void runRemoteOp("fetch")}
          disabled={activeOp !== null}
          className="shrink-0 text-xs"
        >
          <DownloadCloud className="size-3.5 opacity-70" />
          <span className="flex-1">{opLabels.fetch}</span>
        </DropdownMenuItem>
        <DropdownMenuItem
          onClick={() => void runRemoteOp("pull")}
          disabled={activeOp !== null}
          className="shrink-0 text-xs"
        >
          <ArrowDownToLine className="size-3.5 opacity-70" />
          <span className="flex-1">{opLabels.pull}</span>
          {git.behind > 0 ? (
            <span className="text-[10px] tabular-nums text-muted-foreground">↓{git.behind}</span>
          ) : null}
        </DropdownMenuItem>
        <DropdownMenuItem
          onClick={() => void runRemoteOp("push")}
          disabled={activeOp !== null}
          className="shrink-0 text-xs"
        >
          <ArrowUpFromLine className="size-3.5 opacity-70" />
          <span className="flex-1">{hasUpstream ? "Push" : "Publish branch"}</span>
          {git.ahead > 0 ? (
            <span className="text-[10px] tabular-nums text-muted-foreground">↑{git.ahead}</span>
          ) : null}
        </DropdownMenuItem>
        <DropdownMenuSeparator className="shrink-0" />
        <DropdownMenuItem
          className="shrink-0 text-xs"
          onClick={() => {
            setOpen(false);
            void openGitToolkitAt({ projectId, paneId, view: "main" });
          }}
        >
          <PanelRight className="size-3.5 opacity-70" />
          Open git panel
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
