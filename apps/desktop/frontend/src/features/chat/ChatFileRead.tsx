import { languageOf } from "@/features/files/fileKinds";
import { HighlightedLine } from "./HighlightedLine";
import type { ReadLines } from "./readResult";
import { useHighlight } from "./useHighlight";

/** The part of a file the agent read: in the file's colours, numbered as in the file. */
export function ChatFileRead({ path, read }: { path: string; read: ReadLines }) {
  const tokens = useHighlight(read.code, languageOf(path));
  const lines = read.code.split("\n");
  const width = String(read.numbers[read.numbers.length - 1] ?? 0).length;
  return (
    <div className="max-h-72 overflow-auto py-2 font-mono text-[11px] leading-[1.5]">
      {lines.map((text, i) => (
        <div key={i} className="flex min-w-max">
          <span
            className="shrink-0 select-none pl-3 text-right tabular-nums text-muted-foreground/60"
            style={{ width: `calc(${width}ch + 0.75rem)` }}
          >
            {read.numbers[i]}
          </span>
          <span className="whitespace-pre px-3 text-foreground/85">
            {tokens?.[i] ? <HighlightedLine line={tokens[i]} /> : text || " "}
          </span>
        </div>
      ))}
      {read.note ? <p className="px-3 pt-1 font-sans text-muted-foreground">{read.note}</p> : null}
    </div>
  );
}
