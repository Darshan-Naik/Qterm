import { useState } from "react";
import { ExternalLink, FolderOpen, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { WithTooltip } from "@/components/ui/tooltip";
import { OpenInFinder } from "../../../../wailsjs/go/main/App";
import { revealAbsolute } from "./revealAbs";
import type { MediaKind } from "../fileKinds";
import { ImageView } from "./ImageView";
import { formatBytes, useMediaUrl } from "./useMediaUrl";

/** Images, video, audio and PDFs, shown in the viewer. */
export function MediaViewer({
  kind,
  projectId,
  path,
  absPath,
  absolute,
}: {
  kind: MediaKind;
  projectId: string | null;
  path: string;
  absPath: string;
  absolute: boolean;
}) {
  const state = useMediaUrl({ projectId, path, absolute });
  // Some containers and codecs only other players take.
  const [failedUrl, setFailedUrl] = useState("");
  const name = path.split("/").pop() || path;

  const details = state.kind === "ready" || state.kind === "too-large" ? formatBytes(state.size) : "";

  let body;
  if (state.kind === "loading") {
    body = (
      <div className="flex h-full items-center justify-center text-muted-foreground">
        <Loader2 className="size-4 animate-spin" />
      </div>
    );
  } else if (state.kind === "error") {
    body = <div className="flex h-full items-center justify-center px-4 text-[12px] text-destructive">{state.message}</div>;
  } else if (state.kind === "too-large") {
    body = (
      <div className="flex h-full items-center justify-center px-4 text-[12px] text-muted-foreground">
        Too large to preview
      </div>
    );
  } else if (failedUrl === state.url) {
    body = (
      <div className="flex h-full items-center justify-center px-4 text-[12px] text-muted-foreground">
        This file can't be played here
      </div>
    );
  } else if (kind === "image") {
    body = <ImageView url={state.url} name={name} />;
  } else if (kind === "video") {
    body = (
      <div className="flex h-full items-center justify-center p-4">
        <video src={state.url} controls onError={() => setFailedUrl(state.url)} className="max-h-full max-w-full rounded-sm" />
      </div>
    );
  } else if (kind === "audio") {
    body = (
      <div className="flex h-full items-center justify-center p-4">
        <audio src={state.url} controls onError={() => setFailedUrl(state.url)} className="w-full max-w-md" />
      </div>
    );
  } else {
    body = <iframe title={name} src={state.url} className="h-full w-full border-0 bg-background" />;
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex shrink-0 items-center gap-1 border-b border-border/60 px-2 py-1">
        <span className="truncate text-[11px] text-muted-foreground">{details || name}</span>
        <div className="ml-auto flex items-center gap-0.5">
          <WithTooltip label="Reveal in Finder">
            <Button
              type="button"
              size="icon"
              variant="ghost"
              className="size-7 text-muted-foreground"
              aria-label="Reveal in Finder"
              onClick={() => revealAbsolute(absPath)}
            >
              <FolderOpen className="size-3.5" />
            </Button>
          </WithTooltip>
          <WithTooltip label="Open in default app">
            <Button
              type="button"
              size="icon"
              variant="ghost"
              className="size-7 text-muted-foreground"
              aria-label="Open in default app"
              onClick={() => void OpenInFinder(absPath)}
            >
              <ExternalLink className="size-3.5" />
            </Button>
          </WithTooltip>
        </div>
      </div>
      <div className="min-h-0 flex-1">{body}</div>
    </div>
  );
}
