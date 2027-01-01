import { ArrowRight } from "lucide-react";
import type { ChatApprovalChange } from "@/features/chat/types";
import { ApprovalText } from "./ApprovalText";
import type { TextRun } from "./oddText";

type ApprovalChangesProps = { changes: ChatApprovalChange[]; split: (text: string) => TextRun[] };

const BLOCK = "max-h-40 overflow-y-auto whitespace-pre-wrap break-words rounded-md border border-border/60 px-2.5 py-1.5";

/** Named values as they are and as they would be, a line each; free text as a block before and after. */
export function ApprovalChanges({ changes, split }: ApprovalChangesProps) {
  return (
    <dl className="flex flex-col gap-1.5">
      {changes.map(({ name, from, to, text }) => (
        <div key={name} className={text ? "flex flex-col gap-1" : "flex flex-wrap items-center gap-x-2"}>
          <dt className="text-foreground/85">
            <ApprovalText text={name} split={split} />
          </dt>
          {text ? (
            <>
              {from ? (
                <dd className="flex flex-col gap-1">
                  <span>Now</span>
                  <span className={BLOCK}>
                    <ApprovalText text={from} split={split} />
                  </span>
                  <span>New</span>
                </dd>
              ) : null}
              <dd className={`${BLOCK} text-foreground`}>{to ? <ApprovalText text={to} split={split} /> : "Nothing"}</dd>
            </>
          ) : (
            <dd className="flex min-w-0 flex-wrap items-center gap-1.5">
              <span>{from ? <ApprovalText text={from} split={split} /> : "Nothing"}</span>
              <ArrowRight className="size-3 shrink-0" aria-label="to" />
              <span className="font-medium text-foreground">
                {to ? <ApprovalText text={to} split={split} /> : "Nothing"}
              </span>
            </dd>
          )}
        </div>
      ))}
    </dl>
  );
}
