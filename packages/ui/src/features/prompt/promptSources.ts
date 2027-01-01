import { Call } from "@/engine/runtime";
import { ListPullRequests, PromptItems, PromptTags as AskPromptTags } from "../../../wailsjs/go/main/App";
import type { NamedItem } from "./invocations";
import { agentReferenceId, type ReferenceKind } from "./references";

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

/** A checkout's files. An unchanged list comes back as the one held, not a copy. */
export async function fetchProjectFiles(checkout: string, held?: HeldFiles): Promise<HeldFiles> {
  const list = (version: number) =>
    Call.ByName("main.App.FsListFilesVersioned", checkout, version) as Promise<VersionedFilesRes | null>;
  const res = await list(held?.version ?? 0);
  if (!res) return held ?? { version: 0, items: NO_FILES };
  if (res.files) return { version: res.version, items: res.files };
  if (held && held.version === res.version) return held;
  const full = await list(0);
  return { version: full?.version ?? res.version, items: full?.files ?? NO_FILES };
}

// ── What "@" names besides files ──────────────────────────────────────────

export type TagSession = { id: string; name: string; projectId: string; where: string; color?: string };
export type TagProject = { id: string; name: string; path: string; color?: string };
export type TagModel = { id: string; label: string; description?: string };
export type TagAgent = { adapterId: string; name: string; models: TagModel[] };

/** The sessions (last active first), projects and agents a prompt can tag. */
export type PromptTags = { sessions: TagSession[]; projects: TagProject[]; agents: TagAgent[] };

export const NO_TAGS: PromptTags = { sessions: [], projects: [], agents: [] };

/** What a tag names, for a chip that has only its text to go by. */
export type TagName = { name: string; color?: string };

const names = new Map<string, TagName>();
const nameKey = (kind: ReferenceKind, id: string) => `${kind}:${id}`;

/** As the app last listed it; undefined for one it never did. */
export function tagName(kind: ReferenceKind, id: string): TagName | undefined {
  return names.get(nameKey(kind, id));
}

export function rememberTags(tags: PromptTags): PromptTags {
  for (const s of tags.sessions) names.set(nameKey("session", s.id), s);
  for (const p of tags.projects) names.set(nameKey("project", p.id), p);
  for (const a of tags.agents) {
    names.set(nameKey("agent", a.adapterId), { name: a.name });
    for (const m of a.models) {
      names.set(nameKey("agent", agentReferenceId(a.adapterId, m.id)), { name: `${a.name} · ${m.label}` });
    }
  }
  return tags;
}

export async function fetchPromptTags(): Promise<PromptTags> {
  const res = await AskPromptTags();
  return rememberTags({
    sessions: res?.sessions ?? [],
    projects: res?.projects ?? [],
    agents: (res?.agents ?? []).map((a) => ({ ...a, models: a.models ?? [] })),
  });
}

// ── Pull requests ─────────────────────────────────────────────────────────

export type PromptPullRequest = {
  number: number;
  title: string;
  url: string;
  state: "open" | "draft" | "merged" | "closed";
  author: string;
};

type KnownPullRequest = Pick<PromptPullRequest, "title" | "state"> & { projectId: string };

// A tag is only the address; its chip shows more where it can.
const pullRequests = new Map<string, KnownPullRequest>();

export function rememberPullRequests(projectId: string, prs: readonly PromptPullRequest[]): void {
  for (const { url, title, state } of prs) pullRequests.set(url, { projectId, title, state });
}

/** What is known of a pull request "#" offered, by its address. */
export function knownPullRequest(url: string): KnownPullRequest | undefined {
  return pullRequests.get(url);
}

/** A repository's open pull requests that match. One asked for by its number comes back whether it is open or not. */
export async function fetchPullRequests(folder: string, projectId: string, query: string): Promise<PromptPullRequest[]> {
  const res = await ListPullRequests(folder, query, "open", false);
  const prs = (res?.prs ?? []) as PromptPullRequest[];
  rememberPullRequests(projectId, prs);
  return prs;
}
