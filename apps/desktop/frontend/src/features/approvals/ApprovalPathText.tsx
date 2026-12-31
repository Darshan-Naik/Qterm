import { ApprovalText } from "./ApprovalText";
import type { ApprovalPath } from "./approvalPath";
import type { TextRun } from "./oddText";

type ApprovalPathTextProps = { path: ApprovalPath; split: (text: string) => TextRun[] };

/** A path told from the session's folder, whole on hover. The folder itself is said to be it. */
export function ApprovalPathText({ path, split }: ApprovalPathTextProps) {
  return (
    <span title={path.shown === path.text ? undefined : path.text}>
      <ApprovalText text={path.shown} split={split} />
      {path.isFolder ? <span className="font-sans text-muted-foreground"> · the session’s folder</span> : null}
    </span>
  );
}
