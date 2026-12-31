import { memo, useMemo } from "react";
import { ChatDiffFileView } from "./ChatDiffFileView";
import { parseChatDiff } from "./chatDiff";

/** A change the agent made, as a unified diff: one collapsible section per file. */
export const ChatDiffBlock = memo(function ChatDiffBlock({
  diff,
  path,
  cwd = "",
  numbered = true,
  onOpenDiff,
}: {
  diff: string;
  /** Used when the diff has no file headers of its own. */
  path?: string;
  cwd?: string;
  /** False for edits known only by their input: they have no place in the file to number from. */
  numbered?: boolean;
  onOpenDiff?: (path: string) => Promise<boolean>;
}) {
  const files = useMemo(() => parseChatDiff(diff), [diff]);
  if (files.length === 0) return null;
  return (
    <div className="divide-y divide-border/40">
      {files.map((file, i) => (
        <ChatDiffFileView
          key={`${file.path || path || ""}:${i}`}
          file={file}
          path={file.path || path}
          cwd={cwd}
          numbered={numbered}
          onOpenDiff={onOpenDiff}
        />
      ))}
    </div>
  );
});
