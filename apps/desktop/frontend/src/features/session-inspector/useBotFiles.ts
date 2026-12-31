import { useCallback, useEffect, useState } from "react";
import { BotFiles } from "../../../wailsjs/go/main/App";
import { useUI } from "@/store/ui";

export type BotFile = {
  relPath: string;
  path: string;
  name: string;
  kind: string;
  firstLine: string;
};

type BotFolder = { dir: string; files: BotFile[] };

const EMPTY: BotFolder = { dir: "", files: [] };

/**
 * What is in a bot's folder. Read again as the bot's activity changes, since
 * it writes there mid-turn, and when the window is come back to.
 */
export function useBotFiles(botId: string, botSessionId: string): { folder: BotFolder; reload: () => Promise<void> } {
  const [loaded, setLoaded] = useState<{ botId: string; folder: BotFolder } | null>(null);
  const activity = useUI((s) => s.paneAnimations[botSessionId] || "none");

  const reload = useCallback(
    () =>
      BotFiles(botId)
        .then(({ dir, files }) => setLoaded({ botId, folder: { dir, files: files ?? [] } }))
        .catch(() => undefined),
    [botId]
  );

  useEffect(() => void reload(), [reload, activity]);
  useEffect(() => {
    window.addEventListener("focus", reload);
    return () => window.removeEventListener("focus", reload);
  }, [reload]);

  return { folder: loaded?.botId === botId ? loaded.folder : EMPTY, reload };
}
