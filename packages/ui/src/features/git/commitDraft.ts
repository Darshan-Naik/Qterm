import { createStore } from "qortex-store-react";
import { createUseStore } from "@/store/createUseStore";
import { toast } from "sonner";
import { setUnsaved } from "@/lib/unsavedWork";
import { GenerateGitCommitMessage } from "../../../wailsjs/go/main/App";

// Commit-box state that outlives the panel: the message being written per
// repo, and which repos have a message being generated. Generation keeps
// running when the panel closes and lands in the draft when it finishes.

type CommitDraftState = {
  drafts: Record<string, string>;
  generating: Record<string, boolean>;
};

export const commitDraftStore = createStore<CommitDraftState>({ drafts: {}, generating: {} });
export const useCommitDraft = createUseStore(commitDraftStore);

export function setCommitDraft(path: string, message: string) {
  const { drafts } = commitDraftStore.get();
  if ((drafts[path] ?? "") === message) return;
  const next = { ...drafts };
  if (message) next[path] = message;
  else delete next[path];
  commitDraftStore.set({ drafts: next });
  setUnsaved(`commit:${path}`, message.trim() !== "");
}

function setGenerating(path: string, on: boolean) {
  const { generating } = commitDraftStore.get();
  const next = { ...generating };
  if (on) next[path] = true;
  else delete next[path];
  commitDraftStore.set({ generating: next });
}

/** Writes a message for what's staged in path with the default agent CLI. */
export async function generateCommitMessage(path: string) {
  if (!path || commitDraftStore.get().generating[path]) return;
  setGenerating(path, true);
  try {
    const res = await GenerateGitCommitMessage(path);
    if (res?.ok && res.message) setCommitDraft(path, res.message);
    else toast.error(res?.error || "Could not write a commit message");
  } catch (err) {
    toast.error(err instanceof Error ? err.message : String(err));
  } finally {
    setGenerating(path, false);
  }
}
