import { cn } from "@/lib/utils";
import { ApprovalFields } from "./ApprovalFields";
import { ApprovalPathText } from "./ApprovalPathText";
import { ApprovalText } from "./ApprovalText";
import type { ApprovalFile } from "./describeApproval";
import type { TextRun } from "./oddText";

type ApprovalFileChangeProps = { file: ApprovalFile; split: (text: string) => TextRun[] };

const ROW: Record<string, string> = {
  "+": "bg-(--diff-add-bg)",
  "-": "bg-(--diff-del-bg)",
  "@": "text-muted-foreground",
  "\\": "text-muted-foreground",
};

/** One file of a request: what happens to it, then every line of the change. */
export function ApprovalFileChange({ file, split }: ApprovalFileChangeProps) {
  // The card already names the file of a lone edit or write.
  const headed = file.path || file.movedTo || (file.verb !== "Edit" && file.verb !== "Write");
  return (
    <div className="flex flex-col gap-1">
      {headed ? (
        <div className="break-words px-3 font-mono text-meta text-muted-foreground">
          <span className="font-sans">{file.verb}</span>{" "}
          {file.path ? <ApprovalPathText path={file.path} split={split} /> : null}
          {file.movedTo ? (
            <>
              {" → "}
              <ApprovalPathText path={file.movedTo} split={split} />
            </>
          ) : null}
        </div>
      ) : null}
      <pre dir="ltr" className="whitespace-pre-wrap break-words text-left font-mono text-meta leading-normal">
        {file.rows.map((row, i) => (
          <div key={i} className={cn("px-3", ROW[row[0]])}>
            {row ? <ApprovalText text={row} split={split} /> : " "}
          </div>
        ))}
      </pre>
      {file.fields.length > 0 ? (
        <div className="px-3 text-meta text-muted-foreground">
          <ApprovalFields fields={file.fields} split={split} />
        </div>
      ) : null}
    </div>
  );
}
