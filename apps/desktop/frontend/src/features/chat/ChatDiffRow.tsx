import { cn } from "@/lib/utils";
import type { DiffLine } from "@/features/diff";

const SIGN: Record<DiffLine["kind"], string> = { add: "+", del: "-", context: " ", hunk: " " };

/** One line of a change in the chat: one number column, the sign, the text. */
export function ChatDiffRow({
  line,
  numbered,
  width,
}: {
  line: DiffLine;
  numbered: boolean;
  /** Characters the number column needs. */
  width: number;
}) {
  if (line.kind === "hunk") {
    return <div className="select-none px-3 text-muted-foreground/60">⋯</div>;
  }
  const no = line.kind === "del" ? line.oldNo : line.newNo;
  return (
    <div
      className={cn(
        "flex min-w-max",
        line.kind === "add" && "bg-status-success/10",
        line.kind === "del" && "bg-status-error/10"
      )}
    >
      {numbered ? (
        <span
          className="shrink-0 select-none pl-3 text-right tabular-nums text-muted-foreground/60"
          style={{ width: `calc(${width}ch + 0.75rem)` }}
        >
          {no ?? ""}
        </span>
      ) : null}
      <span
        className={cn(
          "shrink-0 select-none px-2",
          line.kind === "add" && "text-status-success",
          line.kind === "del" && "text-status-error"
        )}
      >
        {SIGN[line.kind]}
      </span>
      <span className="whitespace-pre pr-3">{line.text || " "}</span>
    </div>
  );
}
