import { useEffect, useMemo, useSyncExternalStore } from "react";
import { useLiveFolder } from "@/hooks/useLiveFolder";
import { FsMtimeAbsolute } from "../../../wailsjs/go/main/App";
import { documents } from "./documents";
import type { OpenDocument } from "./documentShelf";

/** How often an open file is looked at on disk where changes can't be followed. */
const DISK_CHECK_MS = 4000;

/** What `pick` takes from an open file, kept up to date. It returns something stable: a flag, a string, a part as it is. */
export const useFileValue = <T,>(file: OpenDocument, pick: (file: OpenDocument) => T): T =>
  useSyncExternalStore(file.subscribe, () => pick(file));

/**
 * A file open in an editor, read when it comes up and again whenever it changes
 * on disk: agents edit files while they are open. `root` is the folder watched.
 */
export function useFileDocument(absPath: string, enabled: boolean, root: string | undefined): OpenDocument {
  const file = useMemo(() => documents.open(absPath), [absPath]);

  useEffect(() => file.hold(), [file]);

  useEffect(() => {
    if (enabled) void file.doc.refresh();
  }, [file, enabled]);

  const checkDisk = async () => {
    const known = file.reads().last;
    const { disk, saving } = file.doc.getSnapshot();
    if (saving) return;
    // Cheap while nothing happened, which is nearly always.
    const onDisk = await FsMtimeAbsolute(file.absPath).catch(() => 0);
    if (disk.kind === "same" && known?.kind === "text" && onDisk && Math.round(onDisk) === Math.round(known.mtimeMs ?? 0)) return;
    await file.doc.refresh();
  };
  useLiveFolder(root, () => void checkDisk(), { enabled, pollMs: DISK_CHECK_MS });

  return file;
}
