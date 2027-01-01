import { useCallback, useEffect, useState } from "react";
import { ExternalLink } from "lucide-react";
import { toast } from "sonner";
import { BotFiles, BotMemoryRead, BotMemoryWrite } from "../../../wailsjs/go/main/App";
import { openFileViewer } from "@/features/files/open";
import { botMemoryKey } from "@/lib/botTexts";
import { botMemoryIo } from "@/lib/textSources";
import { useUI } from "@/store/ui";
import { BotTextEditor } from "./BotTextEditor";
import { BotTextView } from "./BotTextView";
import { useRefresh } from "./inspectorContext";
import { InspectorSection } from "./InspectorSection";
import { textButton } from "./styles";
import { linesOf, useBotDraft } from "./useBotDraft";

/** What the bot remembers, editable; read again whenever its turn ends. */
export function BotMemorySection({ botId, botName, botSessionId }: { botId: string; botName: string; botSessionId: string }) {
  const key = botMemoryKey(botId);
  const [loaded, setLoaded] = useState({ text: "", version: "" });
  const draft = useBotDraft(key);
  // The bot writes its memory during a turn: re-read when its activity changes.
  const anim = useUI((s) => s.paneAnimations[botSessionId] || "none");

  const load = useCallback(
    () =>
      BotMemoryRead(botId)
        .then((read) => setLoaded({ text: read?.text || "", version: read?.version || "" }))
        .catch(() => undefined),
    [botId]
  );
  useEffect(() => void load(), [load, anim]);
  useRefresh(load);

  const openFile = async () => {
    try {
      const { memoryPath, files } = await BotFiles(botId);
      if (!files?.some((f) => f.kind === "memory")) await BotMemoryWrite(botId, loaded.text, loaded.version);
      openFileViewer({ projectId: null, path: memoryPath });
    } catch {
      toast.error("Could not open the file");
    }
  };

  const text = loaded.text.trim();
  return (
    <InspectorSection id="bot-memory" summary={draft.unsaved ? "Unsaved" : linesOf(text)}>
      {draft.editing ? (
        <BotTextEditor
          textKey={key}
          path={`${botName}’s memory`}
          io={() => botMemoryIo(botId)}
          label="Memory"
          hint="Read at its next start"
          autoFocus={draft.autoFocus}
          onDone={() => {
            draft.done();
            void load();
          }}
          onLeft={draft.settle}
        />
      ) : (
        <div className="flex flex-col gap-1">
          <BotTextView text={text} empty="Nothing remembered yet." />
          <div className="-mx-1.5 flex items-center gap-1">
            <button type="button" className={textButton} onClick={draft.edit}>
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
      )}
    </InspectorSection>
  );
}
