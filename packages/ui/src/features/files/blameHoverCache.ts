// What the blame hover shows for a commit, read once per repo and hash. The
// commit is immutable; its pull request is looked up only after the cursor
// rests, and an answer (or none) is kept for the session.
import * as monaco from "monaco-editor";
import { GetGitCommitInfo, PullRequestForCommit } from "../../../wailsjs/go/main/App";
import { BrowserOpenURL } from "../../../wailsjs/runtime/runtime";
import type { BlameHoverPR } from "./blameHover";

type CommitInfo = Awaited<ReturnType<typeof GetGitCommitInfo>>;

const MAX = 300;
const infos = new Map<string, CommitInfo | null>();
const prs = new Map<string, BlameHoverPR | null>();
const pending = new Map<string, Promise<void>>();

function remember<T>(map: Map<string, T>, key: string, value: T) {
  map.delete(key);
  map.set(key, value);
  if (map.size > MAX) map.delete(map.keys().next().value as string);
}

export function cachedCommitInfo(repo: string, hash: string): CommitInfo | null | undefined {
  return infos.get(`${repo}|${hash}`);
}

export function cachedCommitPR(repo: string, hash: string): BlameHoverPR | null | undefined {
  return prs.get(`${repo}|${hash}`);
}

/** Reads the commit and its pull request; resolves when both are cached. */
export function loadBlameHover(repo: string, hash: string): Promise<void> {
  const key = `${repo}|${hash}`;
  if (infos.has(key) && prs.has(key)) return Promise.resolve();
  const inflight = pending.get(key);
  if (inflight) return inflight;
  const info = infos.has(key)
    ? Promise.resolve()
    : GetGitCommitInfo(repo, hash)
        .then((c) => remember(infos, key, c?.ok ? c : null))
        .catch(() => remember(infos, key, null));
  const pr = prs.has(key)
    ? Promise.resolve()
    : PullRequestForCommit(repo, hash)
        .then((l) => {
          const s = l?.pr;
          remember(prs, key, s ? { number: s.number, title: s.title, url: s.url, state: s.state } : null);
        })
        .catch(() => remember(prs, key, null));
  const done = Promise.all([info, pr]).then(() => {
    pending.delete(key);
  });
  pending.set(key, done);
  return done;
}

let opener: monaco.IDisposable | null = null;

/** Web links in editor hovers open in the system browser. */
export function ensureWebLinkOpener() {
  if (opener) return;
  opener = monaco.editor.registerLinkOpener({
    open(resource) {
      if (resource.scheme !== "http" && resource.scheme !== "https") return false;
      BrowserOpenURL(resource.toString(true));
      return true;
    },
  });
}
