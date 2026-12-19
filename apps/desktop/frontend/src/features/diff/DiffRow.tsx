import { cn } from "@/lib/utils";
import type { DiffLine } from "./parseDiff";

const LINE_TONE: Record<DiffLine["kind"], string> = {
  context: "",
  add: "bg-emerald-500/10",
  del: "bg-rose-500/10",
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
    <div className={cn("flex font-mono text-[11.5px] leading-[1.55]", LINE_TONE[line.kind])}>
      <span className="w-10 shrink-0 select-none pr-2 text-right tabular-nums text-muted-foreground/60">
        {line.oldNo ?? ""}
      </span>
      <span className="w-10 shrink-0 select-none pr-2 text-right tabular-nums text-muted-foreground/60">
        {line.newNo ?? ""}
      </span>
      <span
        className={cn(
          "w-4 shrink-0 select-none text-center",
          line.kind === "add" && "text-emerald-500",
          line.kind === "del" && "text-rose-500"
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
