import { useEffect, useState } from "react";
import { FsReadMedia, FsReadMediaAbsolute } from "../../../../wailsjs/go/main/App";

export type MediaState =
  | { kind: "loading" }
  | { kind: "ready"; url: string; mime: string; size: number }
  | { kind: "too-large"; size: number }
  | { kind: "error"; message: string };

export function mediaBlob(base64: string, mime: string): Blob {
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}

/** Read a media file into a blob URL for <img>, <video>, <audio> or a PDF frame. */
export function useMediaUrl(opts: { projectId: string | null; path: string; absolute: boolean; reloadToken?: number }) {
  const { projectId, path, absolute, reloadToken } = opts;
  const [state, setState] = useState<MediaState>({ kind: "loading" });

  useEffect(() => {
    let alive = true;
    let url: string | null = null;
    setState((prev) => (prev.kind === "ready" ? prev : { kind: "loading" }));
    const read = absolute || !projectId ? FsReadMediaAbsolute(path) : FsReadMedia(projectId, path);
    void read
      .then((res) => {
        if (!alive) return;
        if (res.error) setState({ kind: "error", message: res.error });
        else if (res.tooLarge) setState({ kind: "too-large", size: res.size });
        else {
          url = URL.createObjectURL(mediaBlob(res.data || "", res.mime));
          setState({ kind: "ready", url, mime: res.mime, size: res.size });
        }
      })
      .catch((e) => {
        if (alive) setState({ kind: "error", message: String((e as { message?: string })?.message || e) });
      });
    return () => {
      alive = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [projectId, path, absolute, reloadToken]);

  return state;
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}
