import { useEffect, useMemo, useRef, type MouseEvent } from "react";
import { openWebLink } from "@/features/browser/openLink";
import { cn } from "@/lib/utils";
import { classifyLink } from "./links";
import { findHeading, renderMarkdown } from "./renderMarkdown";
import { useCodeColors } from "./useCodeColors";
import { useCodeHeads } from "./useCodeHeads";

/** Reads a picture the document names by path; null when there isn't one. */
export type LoadImage = (path: string) => Promise<Blob | null>;

/**
 * A markdown document. Links never take the window with them: web ones open
 * where the user has links open, in-page ones scroll, and files go to
 * onOpenFile (paths as written). Without it, links to files do nothing.
 */
export function MarkdownView({
  source,
  breaks,
  className,
  onOpenFile,
  loadImage,
}: {
  source: string;
  breaks?: boolean;
  className?: string;
  onOpenFile?: (path: string, line?: number) => void;
  loadImage?: LoadImage;
}) {
  const ref = useRef<HTMLDivElement>(null);
  // The element's content is this object: a new one would redraw it and lose
  // the colours and pictures put in below.
  const html = useMemo(() => ({ __html: renderMarkdown(source, { breaks }) }), [source, breaks]);
  useCodeColors(ref, html);
  const codeHeads = useCodeHeads(ref, html);

  useEffect(() => {
    const root = ref.current;
    if (!root || !loadImage) return;
    let alive = true;
    const urls: string[] = [];
    for (const img of root.querySelectorAll("img")) {
      const target = classifyLink(img.getAttribute("src") ?? "");
      if (target?.kind !== "file") continue;
      void loadImage(target.path)
        .catch(() => null)
        .then((blob) => {
          if (!alive || !blob) return;
          const url = URL.createObjectURL(blob);
          urls.push(url);
          img.src = url;
        });
    }
    return () => {
      alive = false;
      for (const url of urls) URL.revokeObjectURL(url);
    };
  }, [html, loadImage]);

  const onClick = (e: MouseEvent<HTMLDivElement>) => {
    const anchor = (e.target as HTMLElement).closest?.("a");
    if (!anchor) return;
    e.preventDefault();
    const link = classifyLink(anchor.getAttribute("href") ?? "");
    if (link?.kind === "web") openWebLink(link.url, e);
    else if (link?.kind === "file") onOpenFile?.(link.path, link.line);
    else if (link && ref.current) findHeading(ref.current, link.id)?.scrollIntoView({ block: "start" });
  };

  return (
    <>
      <div ref={ref} className={cn("markdown-view", className)} onClick={onClick} dangerouslySetInnerHTML={html} />
      {codeHeads}
    </>
  );
}
