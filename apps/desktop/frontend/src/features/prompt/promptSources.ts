import { Call } from "@wailsio/runtime";
import { PromptItems } from "../../../wailsjs/go/main/App";
import type { NamedItem } from "./invocations";

// What a prompt menu offers, asked of the app. No store and no query cache, so
// a window that loads only its own page can ask too.

/** What an agent can be told to call by name in a folder. */
export type PromptNamesFound = {
  commands: (NamedItem & { argumentHint?: string; skill?: boolean })[];
  servers: NamedItem[];
};

export async function fetchPromptItems(adapterId: string, folder: string): Promise<PromptNamesFound> {
  const res = await PromptItems(adapterId, folder);
  return { commands: res?.commands ?? [], servers: res?.servers ?? [] };
}

export type HeldFiles = { version: number; items: string[] };
type VersionedFilesRes = { version: number; files: string[] | null };

const NO_FILES: string[] = [];

/** The project's files. An unchanged list comes back as the one held, not a copy. */
export async function fetchProjectFiles(projectId: string, held?: HeldFiles): Promise<HeldFiles> {
  const list = (version: number) =>
    Call.ByName("main.App.FsListFilesVersioned", projectId, version) as Promise<VersionedFilesRes | null>;
  const res = await list(held?.version ?? 0);
  if (!res) return held ?? { version: 0, items: NO_FILES };
  if (res.files) return { version: res.version, items: res.files };
  if (held && held.version === res.version) return held;
  const full = await list(0);
  return { version: full?.version ?? res.version, items: full?.files ?? NO_FILES };
}
