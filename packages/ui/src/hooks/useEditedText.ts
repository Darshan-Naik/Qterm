import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { keepDocument, keptDocument, reclaimDocument } from "@/lib/keptDocuments";
import { saveAsTyped } from "@/lib/saveAsTyped";
import { createTextDocument, isDirty, type DocIo, type DocSnapshot, type TextDocument } from "@/lib/textDocument";
import { trackDocument } from "@/lib/trackDocument";

const REFRESH_MS = 4_000;

type Options = {
  key: string;
  /** What the user is told is unsaved. */
  path: string;
  /** Unsaved text outlives the component (lib/keptDocuments.ts). */
  keeps?: boolean;
  /** It has no Save button: saved as typing pauses, and when the component goes. */
  selfSaving?: boolean;
};

/**
 * Text edited in place outside a file tab: made for `key`, read when it is
 * shown, and again now and then in case an agent writes it meanwhile. Unsaved text is listed with the window's other unsaved work.
 */
export function useEditedText(io: () => DocIo, { key, path, keeps = false, selfSaving = false }: Options): { doc: TextDocument; state: DocSnapshot } {
  const [doc] = useState(() => keptDocument(key) ?? createTextDocument(io()));
  const state = useSyncExternalStore(doc.subscribe, doc.getSnapshot);
  const latest = useRef({ path, keeps });
  latest.current = { path, keeps };

  useEffect(() => {
    reclaimDocument(key);
    const stop = trackDocument(doc, { key, path: latest.current.path, autoSaves: () => selfSaving });
    const saveRest = selfSaving ? saveAsTyped(doc) : null;
    return () => {
      saveRest?.();
      if (latest.current.keeps && isDirty(doc.getSnapshot())) keepDocument(key, doc, stop);
      else stop();
    };
  }, [doc, key, selfSaving]);

  useEffect(() => {
    void doc.refresh();
    const timer = window.setInterval(() => {
      if (!document.hidden) void doc.refresh();
    }, REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [doc]);

  return { doc, state };
}
