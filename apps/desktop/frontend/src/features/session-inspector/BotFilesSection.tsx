import { useState } from "react";
import { BookText, FileText, FolderOpen, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { CreateBotFile, DeleteBotFile, OpenInFinder } from "../../../wailsjs/go/main/App";
import { openFileViewer } from "@/features/files/open";
import { confirm } from "@/lib/confirm";
import { errorMessage } from "@/lib/errorMessage";
import { useRefresh } from "./inspectorContext";
import { InspectorSection } from "./InspectorSection";
import { rowIconButton, textButton } from "./styles";
import { useBotFiles, type BotFile } from "./useBotFiles";

/** Everything in a bot's own folder: its memory, its notes, and what else it wrote. */
export function BotFilesSection({
  botId,
  botName,
  botSessionId,
}: {
  botId: string;
  botName: string;
  botSessionId: string;
}) {
  const { folder, reload } = useBotFiles(botId, botSessionId);
  useRefresh(reload);
  // The new file's name while one is being made.
  const [name, setName] = useState<string | null>(null);
  const [error, setError] = useState("");
  const open = (path: string) => openFileViewer({ projectId: null, path });
  const stopNaming = () => {
    setName(null);
    setError("");
  };

  const create = async () => {
    if (!name?.trim()) return;
    try {
      const file = await CreateBotFile(botId, name.trim());
      stopNaming();
      void reload();
      open(file.path);
    } catch (e) {
      setError(errorMessage(e, "Could not create the file"));
    }
  };

  const remove = async (file: BotFile) => {
    const ok = await confirm({
      title: `Delete “${file.name}”?`,
      description: `Removes ${file.relPath} from ${botName}’s folder.`,
      confirmLabel: "Delete",
      destructive: true,
    });
    if (!ok) return;
    try {
      await DeleteBotFile(botId, file.relPath);
    } catch (e) {
      toast.error(errorMessage(e, "Could not delete the file"));
    }
    void reload();
  };

  const count = folder.files.length;
  return (
    <InspectorSection id="bot-files" summary={count === 0 ? "None" : `${count} ${count === 1 ? "file" : "files"}`}>
      {folder.files.length === 0 ? (
        <p className="py-1 text-xs text-muted-foreground">No files yet.</p>
      ) : (
        <ul className="-mx-1.5 flex max-h-64 flex-col overflow-y-auto">
          {folder.files.map((file) => {
            const Icon = file.kind === "note" ? BookText : FileText;
            return (
              <li
                key={file.relPath}
                className="group/row flex items-start gap-2 rounded-md px-1.5 py-1 hover:bg-hover"
              >
                <Icon className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
                <button
                  type="button"
                  title={file.relPath}
                  onClick={() => open(file.path)}
                  className="flex min-w-0 flex-1 flex-col text-left text-xs"
                >
                  <span className="flex min-w-0 items-baseline gap-1.5">
                    <span className="truncate">{file.name}</span>
                    {file.kind !== "file" ? (
                      <span className="shrink-0 rounded bg-secondary px-1 text-tiny text-muted-foreground">
                        {file.kind}
                      </span>
                    ) : null}
                  </span>
                  {file.firstLine ? (
                    <span className="truncate text-meta text-muted-foreground">{file.firstLine}</span>
                  ) : null}
                </button>
                {file.kind !== "memory" ? (
                  <button
                    type="button"
                    aria-label={`Delete ${file.name}`}
                    title="Delete file"
                    className={rowIconButton}
                    onClick={() => void remove(file)}
                  >
                    <Trash2 className="size-3" />
                  </button>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}

      {name !== null ? (
        <form
          className="mt-1 flex flex-col gap-1"
          onSubmit={(e) => {
            e.preventDefault();
            void create();
          }}
        >
          <input
            value={name}
            autoFocus
            aria-label="File name"
            placeholder="review-guide or data/list.csv"
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== "Escape") return;
              e.stopPropagation();
              stopNaming();
            }}
            className="rounded-md border border-input bg-background px-2 py-1 text-xs outline-none focus-ring"
          />
          {error ? <p className="text-meta text-destructive">{error}</p> : null}
          <div className="-mx-1.5 flex items-center gap-1">
            <button type="submit" className={textButton} disabled={!name.trim()}>
              Create
            </button>
            <button type="button" className={textButton} onClick={stopNaming}>
              Cancel
            </button>
          </div>
        </form>
      ) : (
        <div className="-mx-1.5 mt-1 flex items-center gap-1">
          <button
            type="button"
            className={`${textButton} inline-flex items-center gap-1`}
            onClick={() => setName("")}
          >
            <Plus className="size-3" /> New file
          </button>
          {folder.dir ? (
            <button
              type="button"
              className={`${textButton} inline-flex items-center gap-1 text-muted-foreground`}
              onClick={() => void OpenInFinder(folder.dir).catch(() => undefined)}
            >
              <FolderOpen className="size-3" /> Show in Finder
            </button>
          ) : null}
        </div>
      )}
    </InspectorSection>
  );
}
