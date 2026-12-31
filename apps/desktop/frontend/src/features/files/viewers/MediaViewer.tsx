import { lazy, Suspense, useState } from "react";
import { FileWarning } from "lucide-react";
import { DelayedLoading } from "@/components/ui/delayed-loading";
import { EmptyState } from "@/components/ui/empty-state";
import { formatBytes } from "@/lib/formatBytes";
import type { FileGitTarget } from "../fileGitTarget";
import type { MediaKind } from "../fileKinds";
import type { FileCheckout } from "../useFileCheckout";
import { ImageView } from "./ImageView";
import { useMediaUrl } from "./useMediaUrl";
import { ViewerToolbar } from "./ViewerToolbar";

// The engine that draws PDFs is heavy; it loads with the first one opened.
const PdfView = lazy(() => import("./PdfView").then((m) => ({ default: m.PdfView })));

/** Images, video, audio and PDFs, shown in the viewer. */
export function MediaViewer({
  kind,
  path,
  absPath,
  gitTarget,
  checkout,
  shown,
}: {
  kind: MediaKind;
  path: string;
  absPath: string;
  gitTarget: FileGitTarget | null;
  checkout: FileCheckout | null;
  /** False while another tab of its pane is in front. */
  shown: boolean;
}) {
  const state = useMediaUrl(absPath, checkout?.root, shown);
  // Some containers and codecs only other players take.
  const [failedUrl, setFailedUrl] = useState("");
  const [bar, setBar] = useState<HTMLElement | null>(null);
  const name = path.split("/").pop() || path;

  let body;
  if (state.kind === "loading") body = <DelayedLoading label="Loading…" />;
  else if (state.kind === "error") {
    body = <EmptyState icon={FileWarning} title="Couldn’t open this file" description={state.message} />;
  } else if (state.kind === "too-large") {
    body = <EmptyState icon={FileWarning} title="File too large to open" description={`This file is ${formatBytes(state.size)}.`} />;
  } else if (failedUrl === state.url) {
    body = <EmptyState icon={FileWarning} title="This file can’t be played here" />;
  } else if (kind === "image") {
    body = <ImageView url={state.url} name={name} bar={bar} />;
  } else if (kind === "video") {
    body = (
      <div className="flex h-full items-center justify-center bg-muted/30 p-4">
        <video src={state.url} controls onError={() => setFailedUrl(state.url)} className="max-h-full max-w-full rounded-sm" />
      </div>
    );
  } else if (kind === "audio") {
    body = (
      <div className="flex h-full items-center justify-center p-6">
        <audio src={state.url} controls onError={() => setFailedUrl(state.url)} className="w-full max-w-xl" />
      </div>
    );
  } else {
    body = (
      <Suspense fallback={<DelayedLoading label="Loading…" />}>
        <PdfView url={state.url} bar={bar} />
      </Suspense>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col bg-panel">
      <ViewerToolbar path={checkout?.path ?? path} absPath={absPath} gitTarget={gitTarget}>
        <div ref={setBar} className="flex shrink-0 items-center empty:hidden" />
      </ViewerToolbar>
      <div className="min-h-0 flex-1">
        {body}
      </div>
    </div>
  );
}
