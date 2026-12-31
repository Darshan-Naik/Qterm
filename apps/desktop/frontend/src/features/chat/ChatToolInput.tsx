import { memo, useMemo } from "react";
import { ChatDiffBlock } from "./ChatDiffBlock";
import { ChatToolFields } from "./ChatToolFields";
import { HighlightedCode } from "./HighlightedCode";
import { describeToolInput, editsToDiff } from "./toolInput";

/**
 * A tool call's input as what it means: an edit as the lines it changes, a
 * command as the command, a read as the file, anything else as named fields.
 */
export const ChatToolInput = memo(function ChatToolInput({
  input,
  cwd = "",
  pathShown,
  onOpenDiff,
}: {
  input: unknown;
  cwd?: string;
  /** The file is already named on the step's row, so a read doesn't repeat it. */
  pathShown?: boolean;
  onOpenDiff?: (path: string) => Promise<boolean>;
}) {
  const view = useMemo(() => describeToolInput(input, cwd), [input, cwd]);
  switch (view.type) {
    case "none":
      return null;
    case "edits":
      return (
        <ChatDiffBlock
          diff={editsToDiff(view.edits)}
          path={view.path}
          cwd={cwd}
          numbered={false}
          onOpenDiff={onOpenDiff}
        />
      );
    case "command":
      return (
        <div className="flex flex-col">
          {view.description ? (
            <p className="px-3 py-1 text-xs text-muted-foreground">{view.description}</p>
          ) : null}
          <pre className="overflow-x-auto whitespace-pre-wrap break-words px-3 py-1 font-mono text-xs text-foreground/90">
            <span className="select-none text-muted-foreground/70">$ </span>
            <HighlightedCode code={view.command} lang="bash" />
          </pre>
          {view.fields.length ? <ChatToolFields fields={view.fields} /> : null}
        </div>
      );
    case "read":
      if (pathShown) {
        return view.range ? (
          <p className="px-3 py-1 text-xs text-muted-foreground">{view.range}</p>
        ) : null;
      }
      return (
        <p className="break-all px-3 py-1 font-mono text-meta text-muted-foreground">
          {view.path}
          {view.range ? <span className="font-sans"> · {view.range}</span> : null}
        </p>
      );
    case "fields":
      return <ChatToolFields fields={view.fields} />;
    case "raw":
      return (
        <pre className="overflow-x-auto whitespace-pre-wrap break-words px-3 py-1 font-mono text-meta text-muted-foreground">
          {view.text}
        </pre>
      );
  }
});
