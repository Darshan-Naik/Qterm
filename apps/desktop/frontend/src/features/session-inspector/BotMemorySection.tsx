import { useCallback, useEffect, useState } from "react";
import { ExternalLink } from "lucide-react";
import { toast } from "sonner";
import { BotFiles, BotMemoryRead, BotMemoryWrite } from "../../../wailsjs/go/main/App";
import { openFileViewer } from "@/features/files/open";
import { botMemoryKey, hasBotDraft } from "@/lib/botTexts";
import { botMemoryIo } from "@/lib/textSources";
import { useUI } from "@/store/ui";
import { BotTextEditor } from "./BotTextEditor";
import { textButton } from "./styles";

type Editing = "no" | "asked" | "kept";

/** What the bot remembers, editable; read again whenever its turn ends. */
export function BotMemorySection({ botId, botName, botSessionId }: { botId: string; botName: string; botSessionId: string }) {
  const key = botMemoryKey(botId);
  const [loaded, setLoaded] = useState({ text: "", version: "" });
  const [editing, setEditing] = useState<Editing>(() => (hasBotDraft(key) ? "kept" : "no"));
  // The bot writes its memory during a turn: re-read when its activity changes.
  const anim = useUI((s) => s.paneAnimations[botSessionId] || "none");

  const load = useCallback(() => {
    void BotMemoryRead(botId)
      .then((read) => setLoaded({ text: read?.text || "", version: read?.version || "" }))
      .catch(() => undefined);
  }, [botId]);

  useEffect(load, [load, anim]);

  const openFile = async () => {
    try {
      const { memoryPath, files } = await BotFiles(botId);
      if (!files?.some((f) => f.kind === "memory")) await BotMemoryWrite(botId, loaded.text, loaded.version);
      openFileViewer({ projectId: null, path: memoryPath });
    } catch {
      toast.error("Could not open the file");
    }
  };

  if (editing !== "no") {
    return (
      <BotTextEditor
        textKey={key}
        path={`${botName}’s memory`}
        io={() => botMemoryIo(botId)}
        label="Memory"
        hint="Read at its next start"
        autoFocus={editing === "asked"}
        onDone={() => {
          setEditing("no");
          load();
        }}
      />
    );
  }

  const text = loaded.text.trim();
  return (
    <div className="flex flex-col gap-1">
      {text ? (
        <p className="max-h-56 overflow-y-auto whitespace-pre-wrap break-words text-xs leading-relaxed text-foreground/85">
          {text}
        </p>
      ) : (
        <p className="py-1 text-xs text-muted-foreground">Nothing remembered yet.</p>
      )}
      <div className="-mx-1.5 flex items-center gap-1">
        <button type="button" className={textButton} onClick={() => setEditing("asked")}>
          Edit
        </button>
        <button
          type="button"
          title="Open MEMORY.md in the editor"
          className={`${textButton} inline-flex items-center gap-1 text-muted-foreground`}
          onClick={() => void openFile()}
        >
          <ExternalLink className="size-3" /> Open file
        </button>
      </div>
    </div>
  );
}
