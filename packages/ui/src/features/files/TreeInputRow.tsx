import { ChevronRight, File } from "lucide-react";
import { RenameInput } from "./RenameInput";

/** The inline name field a new file or folder is typed into. */
export function TreeInputRow({
  kind,
  depth,
  onCommit,
  onCancel,
}: {
  kind: "file" | "dir";
  depth: number;
  onCommit: (name: string) => void;
  onCancel: () => void;
}) {
  return (
    <div className="flex w-full items-center gap-1 py-0.5 pr-2" style={{ paddingLeft: 8 + depth * 12 }}>
      <span className="flex size-4 shrink-0 items-center justify-center text-muted-foreground">
        {kind === "dir" ? <ChevronRight className="size-3.5" /> : null}
      </span>
      {kind === "file" ? <File className="size-3.5 shrink-0 text-muted-foreground" /> : null}
      <RenameInput
        initialValue=""
        placeholder={kind === "file" ? "File name" : "Folder name"}
        onCommit={onCommit}
        onCancel={onCancel}
      />
    </div>
  );
}
