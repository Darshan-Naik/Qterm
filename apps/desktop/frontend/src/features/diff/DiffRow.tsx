import { cn } from "@/lib/utils";
import type { DiffLine } from "./parseDiff";

const LINE_TONE: Record<DiffLine["kind"], string> = {
  context: "",
  add: "bg-(--diff-add-bg)",
  del: "bg-(--diff-del-bg)",
  hunk: "bg-muted/40 text-muted-foreground",
};

const LINE_MARKER: Record<DiffLine["kind"], string> = {
  context: " ",
  add: "+",
  del: "-",
  hunk: " ",
};

/** One diff row; `html` is its syntax-coloured text when ready (see useDiffHighlight). */
export function DiffRow({ line, html }: { line: DiffLine; html?: string }) {
  return (
    <div className={cn("flex font-mono text-xs leading-[1.55]", LINE_TONE[line.kind])}>
      <span className="w-10 shrink-0 select-none pr-2 text-right tabular-nums text-muted-foreground/70">
        {line.oldNo ?? ""}
      </span>
      <span className="w-10 shrink-0 select-none pr-2 text-right tabular-nums text-muted-foreground/70">
        {line.newNo ?? ""}
      </span>
      <span
        className={cn(
          "w-4 shrink-0 select-none text-center",
          line.kind === "add" && "text-git-added",
          line.kind === "del" && "text-git-deleted"
        )}
      >
        {LINE_MARKER[line.kind]}
      </span>
      {html !== undefined ? (
        <span
          className="min-w-0 flex-1 whitespace-pre-wrap break-all pr-3"
          dangerouslySetInnerHTML={{ __html: html }}
        />
      ) : (
        <span className="min-w-0 flex-1 whitespace-pre-wrap break-all pr-3">{line.text}</span>
      )}
    </div>
  );
}
