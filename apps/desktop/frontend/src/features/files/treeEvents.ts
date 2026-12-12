// Tells mounted file trees that the disk changed under them (an import from
// a Finder drop, a move made elsewhere) and what to reveal afterwards.
export type FileTreeEvent = { projectId: string; reveal?: string };

const listeners = new Set<(ev: FileTreeEvent) => void>();

export function notifyFileTree(ev: FileTreeEvent) {
  for (const cb of listeners) cb(ev);
}

export function onFileTree(cb: (ev: FileTreeEvent) => void): () => void {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}
