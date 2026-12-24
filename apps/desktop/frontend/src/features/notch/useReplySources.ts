import { useEffect, useState } from "react";
import {
  fetchProjectFiles,
  fetchPromptItems,
  type HeldFiles,
  type PromptNamesFound,
} from "@/features/prompt/promptSources";
import type { NotchReplyTo } from "./types";

const NO_NAMES: PromptNamesFound = { commands: [], servers: [] };
const NO_FILES: string[] = [];

// The last answers, so the next alert's menu opens on them while it asks again.
const names = new Map<string, PromptNamesFound>();
const files = new Map<string, HeldFiles>();

/** What a reply's menu offers. `naming` and `mentioning` turn true as something is being typed for it. */
export function useReplySources(to: NotchReplyTo | null | undefined, naming: boolean, mentioning: boolean) {
  const { adapterId = "", folder = "", projectId = "" } = to ?? {};
  const [, redraw] = useState(0);
  const key = `${adapterId} ${folder}`;

  useEffect(() => {
    if (!naming || !adapterId) return;
    let here = true;
    fetchPromptItems(adapterId, folder).then(
      (found) => {
        names.set(key, found);
        if (here) redraw((n) => n + 1);
      },
      () => undefined
    );
    return () => {
      here = false;
    };
  }, [naming, adapterId, folder, key]);

  useEffect(() => {
    if (!mentioning || !projectId) return;
    let here = true;
    fetchProjectFiles(projectId, files.get(projectId)).then(
      (found) => {
        files.set(projectId, found);
        if (here) redraw((n) => n + 1);
      },
      () => undefined
    );
    return () => {
      here = false;
    };
  }, [mentioning, projectId]);

  return { listed: names.get(key) ?? NO_NAMES, files: files.get(projectId)?.items ?? NO_FILES };
}
