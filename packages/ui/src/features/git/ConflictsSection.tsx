import { ArrowDownToLine, ArrowUpToLine, Check, GitMerge } from "lucide-react";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { FileIcon } from "@/features/files/FileIcon";
import { confirm } from "@/lib/confirm";
import { RowActions } from "./RowActions";
import { StatusMark } from "./StatusMark";
import { fileParts, type GitFile } from "./types";

const OPERATION_LABEL: Record<string, string> = {
  merge: "Merge",
  rebase: "Rebase",
  "cherry-pick": "Cherry-pick",
  revert: "Revert",
};

type Side = "ours" | "theirs";
const SIDE_LABEL: Record<Side, string> = { ours: "current", theirs: "incoming" };

/** A merge (or a rebase, …) that stopped: its files in conflict, and going on or giving up. */
export function ConflictsSection({
  conflicted,
  operation,
  busy,
  onOpenFile,
  onAccept,
  onMarkResolved,
  onContinue,
  onAbort,
}: {
  conflicted: GitFile[];
  operation: string;
  busy: string | null;
  onOpenFile: (file: GitFile) => void;
  onAccept: (files: GitFile[], side: Side) => void;
  onMarkResolved: (files: GitFile[]) => void;
  onContinue: () => void;
  onAbort: () => void;
}) {
  if (!operation && conflicted.length === 0) return null;
  const label = operation ? OPERATION_LABEL[operation] || operation : null;
  const count = conflicted.length;

  const abort = async () => {
    const ok = await confirm({
      title: `Abort the ${label?.toLowerCase() || "operation"}?`,
      description: "What you resolved so far is discarded.",
      confirmLabel: `Abort ${label?.toLowerCase() || "operation"}`,
      destructive: true,
    });
    if (ok) onAbort();
  };

  const accept = async (files: GitFile[], side: Side) => {
    const which = SIDE_LABEL[side];
    const ok = await confirm({
      title:
        files.length === 1
          ? `Use the ${which} version of ${fileParts(files[0].path).name}?`
          : `Use the ${which} version of all ${files.length} files?`,
      description: files.length === 1 ? "It replaces the file, which is marked resolved." : "They are replaced and marked resolved.",
      confirmLabel: `Use ${which}`,
      destructive: true,
    });
    if (ok) onAccept(files, side);
  };

  const actions = (files: GitFile[]) => (
    <>
      <IconButton label={files.length > 1 ? "Accept all current" : "Accept current"} disabled={!!busy} onClick={() => void accept(files, "ours")}>
        <ArrowUpToLine />
      </IconButton>
      <IconButton label={files.length > 1 ? "Accept all incoming" : "Accept incoming"} disabled={!!busy} onClick={() => void accept(files, "theirs")}>
        <ArrowDownToLine />
      </IconButton>
      <IconButton label={files.length > 1 ? "Mark all resolved" : "Mark resolved"} disabled={!!busy} onClick={() => onMarkResolved(files)}>
        <Check />
      </IconButton>
    </>
  );

  return (
    <div className="shrink-0 border-b border-sidebar-border/80 pb-1">
      {label ? (
        <div className="mx-2 mt-2 rounded-md border border-status-waiting/30 bg-status-waiting/10 p-2">
          <p className="flex items-center gap-1.5 text-xs font-medium text-status-waiting">
            <GitMerge className="size-3.5 shrink-0" />
            {label} in progress
          </p>
          <p className="mt-0.5 text-meta text-muted-foreground">
            {count > 0
              ? `Resolve ${count} conflict${count === 1 ? "" : "s"}, then continue.`
              : "All conflicts resolved. Continue when ready."}
          </p>
          <div className="mt-2 flex gap-1.5">
            <Button size="sm" variant="ghost" disabled={!!busy} onClick={() => void abort()}>
              Abort
            </Button>
            <Button size="sm" className="flex-1" disabled={!!busy || count > 0} onClick={onContinue}>
              Continue {label.toLowerCase()}
            </Button>
          </div>
        </div>
      ) : null}

      {count > 0 ? (
        <>
          <div className="flex items-center gap-0.5 py-1 pl-3 pr-1.5 text-meta text-muted-foreground">
            <span className="flex-1">
              Conflicts <span className="tabular-nums">{count}</span>
            </span>
            {actions(conflicted)}
          </div>
          <ul className="max-h-40 overflow-y-auto">
            {conflicted.map((file) => {
              const { dir, name } = fileParts(file.path);
              return (
                <li key={file.path} className="group/row relative flex min-w-0 items-center gap-1.5 px-3 py-1.5 hover:bg-hover">
                  <button
                    type="button"
                    title={file.path}
                    className="flex min-w-0 flex-1 items-center gap-1.5 rounded text-left text-xs leading-tight focus-ring"
                    onClick={() => onOpenFile(file)}
                  >
                    <FileIcon path={file.path} />
                    <span className="truncate">{name}</span>
                    {dir ? <span className="min-w-0 truncate text-muted-foreground">{dir}</span> : null}
                  </button>
                  <RowActions>{actions([file])}</RowActions>
                  <StatusMark letter="!" spinning={busy === `resolve:${file.path}`} />
                </li>
              );
            })}
          </ul>
        </>
      ) : null}
    </div>
  );
}
