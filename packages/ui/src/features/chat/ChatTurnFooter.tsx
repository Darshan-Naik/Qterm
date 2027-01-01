import { FileDiff } from "lucide-react";
import { formatDateTime, formatElapsed, formatMessageTime } from "@/lib/formatTime";
import type { TurnSummary } from "./markdownHelpers";

/** What a finished turn came to, in a line under it: the files it changed and how long it took (or when it spoke, in a bot chat). */
export function ChatTurnFooter({
  summary,
  onReview,
}: {
  summary: TurnSummary;
  onReview: (firstFile: string) => void;
}) {
  const { files, durationMs, at } = summary;
  const time =
    at !== undefined ? (
      <span className="tabular-nums text-muted-foreground/75" title={formatDateTime(at)}>
        {formatMessageTime(at)}
      </span>
    ) : durationMs > 0 ? (
      <span className="tabular-nums text-muted-foreground/75">{formatElapsed(durationMs)}</span>
    ) : null;
  return (
    <div className="mt-1.5 flex items-center text-meta text-muted-foreground">
      {files.length > 0 ? (
        <button
          type="button"
          onClick={() => onReview(files[0])}
          title={files.slice(0, 8).join("\n")}
          className="pointer-coarse:min-h-10 inline-flex cursor-pointer items-center gap-1.5 rounded-md px-1.5 py-0.5 transition-colors hover:bg-hover hover:text-foreground focus-ring"
        >
          <FileDiff className="size-3 shrink-0 opacity-75" />
          <span>{files.length === 1 ? "1 file changed" : `${files.length} files changed`}</span>
          {time ? <>· {time}</> : null}
        </button>
      ) : (
        <span className="px-1.5 py-0.5">{time}</span>
      )}
    </div>
  );
}
