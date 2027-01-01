import { useMemo, useState } from "react";
import { transitionIn, useViewTransitionScope, vtKey } from "@/lib/viewTransition";
import { buildFileTree, compactTree, flattenTree } from "./fileTree";
import { GitFileGroupHeader, type GitHeaderAction } from "./GitFileGroupHeader";
import { GitFileRow } from "./GitFileRow";
import { GitFolderRow } from "./GitFolderRow";
import type { GitFile } from "./types";
import { loadGitSectionFolded, saveGitSectionFolded, type GitFilesViewMode } from "./viewMode";

/** One section of the changes list (Changes or Staged), flat or as a tree. */
export function GitFileGroup({
  label,
  files,
  mode,
  action,
  busy,
  actions,
  onToggle,
  onDiscard,
  onOpenFile,
  onOpenSourceFile,
}: {
  label: string;
  files: GitFile[];
  mode: GitFilesViewMode;
  action: "stage" | "unstage";
  busy: string | null;
  actions: GitHeaderAction[];
  /** busyId: what to spin while it runs (a folder's row). */
  onToggle: (files: GitFile[], busyId?: string) => void;
  onDiscard: (files: GitFile[], what: string, busyId?: string) => void;
  /** `keep`: in a tab that stays, not only to be looked at. */
  onOpenFile: (file: GitFile, keep: boolean) => void;
  onOpenSourceFile: (file: GitFile) => void;
}) {
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(() => new Set());
  const [folded, setFolded] = useState(() => loadGitSectionFolded(label));
  // The first section is "Staged" when nothing is unstaged: its fold follows the label.
  const [foldedFor, setFoldedFor] = useState(label);
  if (foldedFor !== label) {
    setFoldedFor(label);
    setFolded(loadGitSectionFolded(label));
  }
  const scope = useViewTransitionScope();
  // Folding glides: the rows go and the section below slides up.
  const toggleFolded = () => {
    const next = !folded;
    saveGitSectionFolded(label, next);
    void transitionIn(scope(), () => setFolded(next));
  };
  const rows = useMemo(
    () => (mode === "tree" ? flattenTree(compactTree(buildFileTree(files)), collapsed) : null),
    [mode, files, collapsed]
  );

  const toggleOpen = (path: string) =>
    void transitionIn(scope(), () =>
      setCollapsed((current) => {
        const next = new Set(current);
        if (next.has(path)) next.delete(path);
        else next.add(path);
        return next;
      })
    );

  const fileRow = (file: GitFile, depth: number) => (
    <div
      key={`${label}:${file.path}`}
      className="[contain-intrinsic-size:auto_24px] [content-visibility:auto]"
      // Keyed by path alone, so a file staged or unstaged glides between sections.
      {...vtKey(`git:${file.path}`)}
    >
      <GitFileRow
        file={file}
        depth={depth}
        showDir={mode === "flat"}
        action={action}
        busy={busy}
        onToggle={() => onToggle([file])}
        onDiscard={() => onDiscard([file], file.path)}
        onOpen={(keep) => onOpenFile(file, keep)}
        onOpenFile={() => onOpenSourceFile(file)}
      />
    </div>
  );

  return (
    <div>
      <GitFileGroupHeader
        label={label}
        count={files.length}
        busy={busy}
        actions={actions}
        folded={folded}
        onToggleFold={toggleFolded}
        vtProps={vtKey(`gitsection:${label}`)}
      />
      {folded
        ? null
        : rows
        ? rows.map(({ node, depth }) =>
            node.kind === "file" ? (
              fileRow(node.file, depth)
            ) : (
              <div
                key={`${label}:dir:${node.path}`}
                className="[contain-intrinsic-size:auto_24px] [content-visibility:auto]"
                {...vtKey(`gitdir:${label}:${node.path}`)}
              >
                <GitFolderRow
                  name={node.name}
                  path={node.path}
                  count={node.files.length}
                  depth={depth}
                  open={!collapsed.has(node.path)}
                  action={action}
                  busy={busy}
                  onToggleOpen={() => toggleOpen(node.path)}
                  onToggle={() => onToggle(node.files, `folder:${node.path}`)}
                  onDiscard={() =>
                    onDiscard(
                      node.files,
                      `${node.files.length} file${node.files.length === 1 ? "" : "s"} in ${node.path}`,
                      `folder:${node.path}`
                    )
                  }
                />
              </div>
            )
          )
        : files.map((file) => fileRow(file, 0))}
    </div>
  );
}
