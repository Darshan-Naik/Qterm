import { FileSymlink, Loader2 } from "lucide-react";
import { IconButton } from "@/components/ui/icon-button";
import { FileIcon } from "@/features/files/FileIcon";
import { openDiffViewer, openFileViewer } from "@/features/files/open";
import { useGitCommitDetail } from "@/queries";
import { GitGraphLanes } from "./GitGraphLanes";
import type { GraphRow } from "./graphLayout";
import { RowActions } from "./RowActions";
import { StatusMark } from "./StatusMark";

const FILE_ROW = 24;

/** Files an opened commit changed; each opens its diff for that commit. */
export function GitCommitFiles({ projectId, path, row }: { projectId: string; path: string; row: GraphRow }) {
  const { hash } = row.commit;
  const q = useGitCommitDetail(path, hash, true);
  const detail = q.data;
  const files = detail?.files ?? [];

  if (!detail || !detail.ok || files.length === 0) {
    return (
      <li className="flex items-center text-meta text-muted-foreground" style={{ height: FILE_ROW }}>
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
        <li className="flex text-meta text-muted-foreground">
          <GitGraphLanes row={row} height={FILE_ROW} continuation />
          <p className="min-w-0 flex-1 select-text whitespace-pre-wrap break-words py-1 pl-2 pr-2">{detail.body}</p>
        </li>
      ) : null}
      {files.map((file) => {
        const slash = file.path.lastIndexOf("/");
        const name = slash === -1 ? file.path : file.path.slice(slash + 1);
        const dir = file.oldPath ? `${file.oldPath} →` : slash === -1 ? "" : file.path.slice(0, slash);
        const open = (keep: boolean) =>
          openDiffViewer(
            {
              projectId,
              repoPath: path,
              path: file.path,
              oldPath: file.oldPath || undefined,
              staged: false,
              commit: hash,
            },
            { keep }
          );
        return (
          <li
            key={file.path}
            className="group/row relative flex items-center rounded-md pr-2 hover:bg-hover"
            style={{ height: FILE_ROW }}
          >
            <GitGraphLanes row={row} height={FILE_ROW} continuation />
            <button
              type="button"
              title={file.oldPath ? `${file.oldPath} → ${file.path}` : file.path}
              className="flex h-full min-w-0 flex-1 cursor-pointer items-center gap-1.5 pl-2 text-left text-xs focus-visible:outline-none"
              onClick={(e) => open(e.metaKey)}
              onDoubleClick={() => open(true)}
            >
              <FileIcon path={file.path} />
              <span className="truncate">{name}</span>
              {dir ? <span className="min-w-0 truncate text-meta text-muted-foreground">{dir}</span> : null}
            </button>
            {file.status !== "D" ? (
              <RowActions>
                <IconButton
                  label="Open file"
                  onClick={() => openFileViewer({ projectId, repoPath: path, path: file.path })}
                >
                  <FileSymlink />
                </IconButton>
              </RowActions>
            ) : null}
            <StatusMark letter={file.status} />
          </li>
        );
      })}
    </>
  );
}
