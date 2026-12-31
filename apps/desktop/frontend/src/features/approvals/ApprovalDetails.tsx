import type { Ref } from "react";
import type { ChatApprovalChange } from "@/features/chat/types";
import { cn } from "@/lib/utils";
import { ApprovalChanges } from "./ApprovalChanges";
import { ApprovalFields } from "./ApprovalFields";
import { ApprovalFileChange } from "./ApprovalFileChange";
import { ApprovalPathText } from "./ApprovalPathText";
import { ApprovalText } from "./ApprovalText";
import type { DescribedApproval } from "./describeApproval";
import type { TextRun } from "./oddText";

type ApprovalDetailsProps = {
  request: DescribedApproval;
  changes: ChatApprovalChange[];
  split: (text: string) => TextRun[];
  boxRef: Ref<HTMLDivElement>;
  onScroll: () => void;
  /** Its height: a popover has less room than the chat. */
  className: string;
};

/** The request whole, in one box that scrolls: what runs, what changes, then everything else there is. */
export function ApprovalDetails({ request, changes, split, boxRef, onScroll, className }: ApprovalDetailsProps) {
  const { command, files, fields, reason } = request;
  const lines = command?.split("\n") ?? [];
  const otherPaths = request.paths.slice(1).filter((p) => !files.some((f) => f.path?.text === p.text));
  return (
    <div
      ref={boxRef}
      onScroll={onScroll}
      className={cn(
        "flex select-text flex-col gap-2 overflow-auto rounded-md border border-border/60 bg-panel py-2 text-meta",
        className
      )}
    >
      {lines.length > 0 ? (
        <pre dir="ltr" className="whitespace-pre-wrap break-words px-3 text-left font-mono text-meta leading-normal">
          {lines.map((line, i) => (
            <div key={i} className="flex">
              {/* Numbered, so a line that wraps can't pass for two. */}
              {lines.length > 1 ? (
                <span
                  className="shrink-0 select-none pr-3 text-right text-muted-foreground/70"
                  style={{ width: `calc(${String(lines.length).length}ch + 0.75rem)` }}
                >
                  {i + 1}
                </span>
              ) : null}
              <span className="min-w-0 flex-1">{line ? <ApprovalText text={line} split={split} /> : " "}</span>
            </div>
          ))}
        </pre>
      ) : null}
      {files.map((file, i) => (
        <ApprovalFileChange key={i} file={file} split={split} />
      ))}
      {changes.length > 0 || reason || fields.length > 0 || otherPaths.length > 0 ? (
        <div className="flex flex-col gap-1.5 px-3 text-muted-foreground">
          {changes.length > 0 ? <ApprovalChanges changes={changes} split={split} /> : null}
          {reason ? (
            <p className="whitespace-pre-wrap break-words">
              <ApprovalText text={reason} split={split} />
            </p>
          ) : null}
          {otherPaths.map((path) => (
            <p key={path.text} className="break-words font-mono text-foreground/85">
              <ApprovalPathText path={path} split={split} />
            </p>
          ))}
          <ApprovalFields fields={fields} split={split} />
        </div>
      ) : null}
    </div>
  );
}
