import { useCallback } from "react";
import { FsReadMedia, FsReadMediaAbsolute } from "../../../wailsjs/go/main/App";
import { MarkdownView } from "@/components/markdown/MarkdownView";
import { resolveFrom } from "@/components/markdown/links";
import { openFileViewer } from "./open";
import { mediaBlob } from "./viewers/useMediaUrl";

/** A markdown file, rendered. Its links and pictures are found from where it is. */
export function MarkdownPreview({
  source,
  projectId,
  repoPath,
  path,
}: {
  source: string;
  projectId: string | null;
  repoPath?: string;
  /** From the project (or repoPath), or absolute. */
  path: string;
}) {
  const openFile = useCallback(
    (target: string, line?: number) => {
      const resolved = resolveFrom(path, target);
      if (!resolved) return;
      openFileViewer({
        projectId: resolved.startsWith("/") ? null : projectId,
        repoPath: resolved.startsWith("/") ? undefined : repoPath,
        path: resolved,
        revealLine: line,
        revealToken: line ? Date.now() : undefined,
        preview: true,
      });
    },
    [projectId, repoPath, path],
  );
  const loadImage = useCallback(
    async (target: string) => {
      const resolved = resolveFrom(path, target);
      if (!resolved) return null;
      const read = resolved.startsWith("/")
        ? await FsReadMediaAbsolute(resolved)
        : repoPath || !projectId
          ? await FsReadMediaAbsolute(`${(repoPath ?? "").replace(/\/+$/, "")}/${resolved}`)
          : await FsReadMedia(projectId, resolved);
      return read.data ? mediaBlob(read.data, read.mime) : null;
    },
    [projectId, repoPath, path],
  );
  return (
    <div className="h-full overflow-auto px-6 py-5">
      <MarkdownView source={source} onOpenFile={openFile} loadImage={loadImage} className="mx-auto max-w-3xl text-read" />
    </div>
  );
}
