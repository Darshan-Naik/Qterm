import { useEffect, useRef, useState } from "react";
import { useLiveFolder } from "@/hooks/useLiveFolder";
import { FsMediaURL, FsReadMediaAbsolute } from "../../../../wailsjs/go/main/App";

export type MediaState =
  | { kind: "loading" }
  | { kind: "ready"; url: string }
  | { kind: "too-large"; size: number }
  | { kind: "error"; message: string };

const DISK_CHECK_MS = 4000;

export function mediaBlob(base64: string, mime: string): Blob {
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}

/**
 * Where a picture, video, sound or PDF can be shown from. The first three are
 * streamed from disk, so a long one starts at once whatever its size; a PDF is
 * read whole. One written again shows as it is now. `root` is the folder watched.
 */
export function useMediaUrl(absPath: string, root: string | undefined, shown: boolean): MediaState {
  const [state, setState] = useState<MediaState>({ kind: "loading" });
  const [asked, setAsked] = useState(0);
  // A streamed file's address changes with it; a PDF read whole stays as read.
  const [streamed, setStreamed] = useState(false);
  useLiveFolder(root, () => setAsked((n) => n + 1), { enabled: streamed && shown, pollMs: DISK_CHECK_MS });

  // It may have been written while it was behind.
  const wasShown = useRef(shown);
  useEffect(() => {
    if (shown && !wasShown.current && streamed) setAsked((n) => n + 1);
    wasShown.current = shown;
  }, [shown, streamed]);

  useEffect(() => {
    let alive = true;
    let blobUrl = "";
    const load = async (): Promise<MediaState> => {
      const { url } = await FsMediaURL(absPath);
      if (alive) setStreamed(!!url);
      if (url) return { kind: "ready", url };
      const read = await FsReadMediaAbsolute(absPath);
      if (read.error) return { kind: "error", message: read.error };
      if (read.tooLarge) return { kind: "too-large", size: read.size };
      if (!alive) return { kind: "loading" };
      blobUrl = URL.createObjectURL(mediaBlob(read.data || "", read.mime));
      return { kind: "ready", url: blobUrl };
    };
    void load()
      .catch((e): MediaState => ({ kind: "error", message: String((e as { message?: string })?.message || e) }))
      .then((next) => {
        if (!alive) return;
        setState((was) => (was.kind === "ready" && next.kind === "ready" && was.url === next.url ? was : next));
      });
    return () => {
      alive = false;
      if (blobUrl) URL.revokeObjectURL(blobUrl);
    };
  }, [absPath, asked]);

  return state;
}
