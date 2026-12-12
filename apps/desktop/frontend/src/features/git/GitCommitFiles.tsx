import { Loader2 } from "lucide-react";
import { getFileIcon } from "@/features/files/fileIcons";
import { openDiffViewer } from "@/features/files/open";
import { cn } from "@/lib/utils";
import { useGitCommitDetail } from "@/queries";
import { GitGraphLanes } from "./GitGraphLanes";
import type { GraphRow } from "./graphLayout";
import { statusTone } from "./types";

const FILE_ROW = 24;

/** Files an opened commit changed; each opens its diff for that commit. */
export function GitCommitFiles({ projectId, path, row }: { projectId: string; path: string; row: GraphRow }) {
  const { hash } = row.commit;
  const q = useGitCommitDetail(path, hash, true);
  const detail = q.data;
  const files = detail?.files ?? [];

  if (!detail || !detail.ok || files.length === 0) {
    return (
      <li className="flex items-center text-[11px] text-muted-foreground" style={{ height: FILE_ROW }}>
        <GitGraphLanes row={row} height={FILE_ROW} continuation />
        <span className="flex items-center gap-1.5 pl-2">
          {!detail ? (
            <>
              <Loader2 className="size-3 animate-spin" />
              Loading…
            </>
          ) : !detail.ok ? (
            detail.error || "Could not read this commit"
          ) : (
            "No file changes"
          )}
        </span>
      </li>
    );
  }

  return (
    <>
      {detail.body ? (
        <li className="flex text-[11px] text-muted-foreground">
          <GitGraphLanes row={row} height={FILE_ROW} continuation />
          <p className="min-w-0 flex-1 whitespace-pre-wrap break-words py-1 pl-2 pr-2">{detail.body}</p>
        </li>
      ) : null}
      {files.map((file) => {
        const { Icon, className: iconClass } = getFileIcon(file.path);
        const slash = file.path.lastIndexOf("/");
        const name = slash === -1 ? file.path : file.path.slice(slash + 1);
        const dir = file.oldPath ? `${file.oldPath} →` : slash === -1 ? "" : file.path.slice(0, slash);
        return (
          <li key={file.path} className="flex items-center rounded-md hover:bg-accent/50" style={{ height: FILE_ROW }}>
            <GitGraphLanes row={row} height={FILE_ROW} continuation />
            <button
              type="button"
              title={file.oldPath ? `${file.oldPath} → ${file.path}` : file.path}
              className="flex h-full min-w-0 flex-1 cursor-pointer items-center gap-1.5 pl-2 text-left text-[12px] focus-visible:outline-none"
              onClick={() =>
                openDiffViewer({
                  projectId,
                  repoPath: path,
                  path: file.path,
                  oldPath: file.oldPath || undefined,
                  staged: false,
                  commit: hash,
                })
              }
            >
              <Icon className={cn("size-3.5 shrink-0", iconClass)} />
              <span className="truncate">{name}</span>
              {dir ? <span className="min-w-0 truncate text-[10.5px] text-muted-foreground">{dir}</span> : null}
            </button>
            <span className={cn("w-6 shrink-0 text-center font-mono text-[10.5px] font-medium", statusTone(file.status))}>
              {file.status}
            </span>
          </li>
        );
      })}
    </>
  );
}
