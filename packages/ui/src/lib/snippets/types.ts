import type { KeyChord } from "@/lib/shortcuts/types";

export type Snippet = {
  id: string;
  name: string;
  body: string;
  keyword?: string;
  chord?: KeyChord;
  send?: boolean;
  /** Only offered in this project (and typed there); unset means everywhere. */
  projectId?: string;
  /** Runs in a new terminal instead of being typed into the focused one. */
  newTerminal?: boolean;
};

export const MAX_SNIPPETS = 100;
export const MAX_SNIPPET_NAME = 80;
export const MAX_SNIPPET_BODY = 8 * 1024;
export const MAX_SNIPPET_KEYWORD = 32;
