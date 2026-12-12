import { useEffect, useState } from "react";
import { toast } from "sonner";
import {
  ArrowDown,
  ArrowDownToLine,
  ArrowUp,
  ArrowUpFromLine,
  DownloadCloud,
  GitBranch,
  Loader2,
} from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { invalidateGit, useGitBranches, useGitStatus } from "@/queries";
import { cn } from "@/lib/utils";
import {
  GitCheckout,
  GitCreateBranch,
  GitFetch,
  GitPull,
  GitPush,
} from "../../../wailsjs/go/main/App";
import { normalizeBranchName, sanitizeBranchInput, validBranchName } from "./branchName";
import { asStatus, trackingLabel } from "./types";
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
  const [open, setOpen] = useState(false);
  const branchQuery = useGitBranches(path, open);
  const [activeOp, setActiveOp] = useState<RemoteOp | null>(null);
  const [createName, setCreateName] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) setCreateName("");
  }, [open]);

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
      await refetch();
      toast.message(`${opLabels[op]} complete`);
    } catch (err) {
      toast.error(String((err as { message?: string })?.message || err || `${opLabels[op]} failed`));
    } finally {
      setActiveOp(null);
    }
  };

  const checkout = async (name: string) => {
    setBusy(true);
    try {
      const r = await GitCheckout(path, name);
      if (r?.ok) {
        invalidateGit(path);
        await refetch();
        setOpen(false);
      } else {
        toast.error(r?.stderr || `Could not switch to ${name}`);
      }
    } catch (err) {
      toast.error(String((err as { message?: string })?.message || err || "Checkout failed"));
    } finally {
      setBusy(false);
    }
  };

  const create = async () => {
    const name = normalizeBranchName(createName);
    if (!validBranchName(name) || busy) return;
    setBusy(true);
    try {
      const r = await GitCreateBranch(path, name);
      if (r?.ok) {
        invalidateGit(path);
        await refetch();
        setOpen(false);
      } else {
        toast.error(r?.stderr || `Could not create ${name}`);
      }
    } catch (err) {
      toast.error(String((err as { message?: string })?.message || err || "Branch creation failed"));
    } finally {
      setBusy(false);
    }
  };

  const branches = (branchQuery.data || []) as Array<{ name?: string; current?: boolean }>;
  const track = trackingLabel(git.ahead, git.behind);

  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger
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
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="flex max-h-96 w-72 flex-col">
        <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden p-1">
          <div className="flex gap-1 px-1 pb-1">
            <input
              value={createName}
              onChange={(e) => setCreateName(sanitizeBranchInput(e.target.value))}
              placeholder="New branch"
              disabled={busy}
              className="h-7 min-w-0 flex-1 rounded-md bg-secondary/70 px-2 text-[12px] outline-none"
              onKeyDown={(e) => {
                // Keep Radix DropdownMenu typeahead from stealing focus while typing a branch name.
                e.stopPropagation();
                if (e.key === "Enter") {
                  e.preventDefault();
                  void create();
                }
              }}
            />
            <button
              type="button"
              disabled={!validBranchName(normalizeBranchName(createName)) || busy}
              className="h-7 rounded-md px-2 text-[11px] hover:bg-accent disabled:opacity-40"
              onClick={() => void create()}
            >
              Create
            </button>
          </div>
          {branches.map((b) => {
            const name = b.name || "";
            if (!name) return null;
            return (
              <DropdownMenuItem
                key={name}
                disabled={busy || !!b.current}
                onClick={() => void checkout(name)}
                className="text-xs"
              >
                <GitBranch className="size-3.5 opacity-70" />
                <span className="min-w-0 flex-1 truncate">{name}</span>
                {b.current ? (
                  <span className="text-[10px] text-muted-foreground">current</span>
                ) : null}
              </DropdownMenuItem>
            );
          })}
        </div>
        <DropdownMenuSeparator className="shrink-0" />
        <DropdownMenuItem
          onClick={() => void runRemoteOp("fetch")}
          disabled={activeOp !== null}
          className="text-xs shrink-0"
        >
          <DownloadCloud className="size-3.5" />
          <span className="flex-1">{opLabels.fetch}</span>
        </DropdownMenuItem>
        <DropdownMenuItem
          onClick={() => void runRemoteOp("pull")}
          disabled={activeOp !== null}
          className="text-xs shrink-0"
        >
          <ArrowDownToLine className="size-3.5" />
          <span className="flex-1">{opLabels.pull}</span>
          {git.behind > 0 ? (
            <span className="text-[10px] tabular-nums text-muted-foreground">↓{git.behind}</span>
          ) : null}
        </DropdownMenuItem>
        <DropdownMenuItem
          onClick={() => void runRemoteOp("push")}
          disabled={activeOp !== null}
          className="text-xs shrink-0"
        >
          <ArrowUpFromLine className="size-3.5" />
          <span className="flex-1">{git.ahead > 0 ? "Push" : "Publish branch"}</span>
          {git.ahead > 0 ? (
            <span className="text-[10px] tabular-nums text-muted-foreground">↑{git.ahead}</span>
          ) : null}
        </DropdownMenuItem>
        <DropdownMenuSeparator className="shrink-0" />
        <DropdownMenuItem
          className="text-xs shrink-0"
          onClick={() => {
            setOpen(false);
            void openGitToolkitAt({ projectId, paneId, view: "main" });
          }}
        >
          Open git panel
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
