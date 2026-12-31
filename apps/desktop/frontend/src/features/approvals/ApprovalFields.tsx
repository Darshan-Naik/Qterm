import { cn } from "@/lib/utils";
import { ApprovalPathText } from "./ApprovalPathText";
import { ApprovalText } from "./ApprovalText";
import type { ApprovalField } from "./describeApproval";
import type { TextRun } from "./oddText";

type ApprovalFieldsProps = { fields: ApprovalField[]; split: (text: string) => TextRun[] };

/** The name as the agent sent it, in words. */
function labelOf(key: string): string {
  const words = key
    .replace(/[_-]+/g, " ")
    .replace(/([a-z\d])([A-Z])/g, "$1 $2")
    .trim()
    .toLowerCase();
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : key;
}

/** The rest of what a request holds. A field the app has no name for is pointed out. */
export function ApprovalFields({ fields, split }: ApprovalFieldsProps) {
  if (fields.length === 0) return null;
  return (
    <dl className="flex flex-col gap-0.5">
      {fields.map((field) => (
        <div
          key={field.key}
          className={cn("flex gap-x-2", (field.text.includes("\n") || field.text.length > 100) && "flex-col")}
        >
          <dt title={field.key} className={cn("shrink-0", field.unknown && "text-status-waiting")}>
            <ApprovalText text={labelOf(field.key)} split={split} />
          </dt>
          <dd
            className={cn("min-w-0 whitespace-pre-wrap break-words text-foreground/85", !field.prose && "font-mono")}
          >
            {field.path ? (
              <ApprovalPathText path={field.path} split={split} />
            ) : (
              <ApprovalText text={field.text} split={split} />
            )}
          </dd>
        </div>
      ))}
    </dl>
  );
}
