import { useId, useMemo, useState } from "react";
import { Check, ChevronDown, ChevronRight, Copy, RotateCcw, ZoomIn, ZoomOut } from "lucide-react";
import { cn } from "@/lib/utils";
import { renderMermaidSvg } from "./mermaidLite";
import type { ChatItem } from "./types";

const MIN_ZOOM = 0.5;
const MAX_ZOOM = 2;
const ZOOM_STEP = 0.25;

export function ChatMermaidCard({ item }: { item: ChatItem }) {
  const [sourceOpen, setSourceOpen] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [copied, setCopied] = useState(false);
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const source = item.code || item.text || "";
  const svg = useMemo(() => renderMermaidSvg(source, `arrow-${uid}`), [source, uid]);

  const copySource = () => {
    if (!source) return;
    void navigator.clipboard?.writeText(source).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1400);
    });
  };

  const zoomOut = () => setZoom((z) => Math.max(MIN_ZOOM, Math.round((z - ZOOM_STEP) * 100) / 100));
  const zoomIn = () => setZoom((z) => Math.min(MAX_ZOOM, Math.round((z + ZOOM_STEP) * 100) / 100));
  const resetZoom = () => setZoom(1);

  return (
    <div className="overflow-hidden rounded-lg border border-border/60 bg-card/70 text-[12.5px]">
      <div className="flex items-center gap-1.5 px-3 py-1.5">
        {svg ? (
          <button
            type="button"
            className="flex min-w-0 items-center gap-1.5 rounded px-1 py-0.5 text-left transition-colors hover:bg-muted/40"
            onClick={() => setSourceOpen((v) => !v)}
            aria-expanded={sourceOpen}
          >
            {sourceOpen ? (
              <ChevronDown className="size-3.5 shrink-0 text-muted-foreground" />
            ) : (
              <ChevronRight className="size-3.5 shrink-0 text-muted-foreground" />
            )}
            <span className="truncate font-medium text-foreground">{item.name || "Diagram"}</span>
            <span className="text-[11px] text-muted-foreground">mermaid</span>
          </button>
        ) : (
          <div className="flex min-w-0 items-center gap-1.5">
            <span className="truncate font-medium text-foreground">{item.name || "Diagram"}</span>
            <span className="text-[11px] text-muted-foreground">mermaid</span>
          </div>
        )}

        <div className="ml-auto flex items-center gap-0.5">
          {svg ? (
            <>
              <button
                type="button"
                title="Zoom out"
                aria-label="Zoom out"
                disabled={zoom <= MIN_ZOOM}
                onClick={zoomOut}
                className="inline-flex size-6 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-accent/60 hover:text-foreground disabled:opacity-40"
              >
                <ZoomOut className="size-3.5" />
              </button>
              <button
                type="button"
                title="Reset zoom"
                aria-label="Reset zoom"
                disabled={zoom === 1}
                onClick={resetZoom}
                className="inline-flex h-6 min-w-10 items-center justify-center gap-0.5 rounded px-1 text-[11px] tabular-nums text-muted-foreground transition-colors hover:bg-accent/60 hover:text-foreground disabled:opacity-60"
              >
                {zoom !== 1 ? <RotateCcw className="size-2.5" /> : null}
                <span>{Math.round(zoom * 100)}%</span>
              </button>
              <button
                type="button"
                title="Zoom in"
                aria-label="Zoom in"
                disabled={zoom >= MAX_ZOOM}
                onClick={zoomIn}
                className="inline-flex size-6 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-accent/60 hover:text-foreground disabled:opacity-40"
              >
                <ZoomIn className="size-3.5" />
              </button>
              <span className="mx-0.5 h-3.5 w-px bg-border/60" aria-hidden />
            </>
          ) : null}

          <button
            type="button"
            onClick={copySource}
            disabled={!source}
            title="Copy mermaid source"
            className="inline-flex h-6 items-center gap-1 rounded px-1.5 text-[11px] text-muted-foreground transition-colors hover:bg-accent/60 hover:text-foreground disabled:opacity-40"
          >
            {copied ? <Check className="size-3 text-emerald-500" /> : <Copy className="size-3" />}
            <span>{copied ? "Copied" : "Copy"}</span>
          </button>
        </div>
      </div>

      <div className="border-t border-border/50 px-3 py-3">
        {svg ? (
          <div className="overflow-auto">
            <div
              className={cn(
                "origin-top-left text-foreground transition-transform duration-100 [&_svg]:mx-auto",
                zoom === 1 && "[&_svg]:max-w-full"
              )}
              style={
                zoom !== 1
                  ? {
                      transform: `scale(${zoom})`,
                      width: `${100 / zoom}%`,
                    }
                  : undefined
              }
              dangerouslySetInnerHTML={{ __html: svg }}
            />
          </div>
        ) : (
          <pre className="overflow-auto whitespace-pre-wrap break-words font-mono text-[11px] text-muted-foreground">
            {source}
          </pre>
        )}
      </div>

      {sourceOpen && svg ? (
        <pre className="overflow-auto whitespace-pre-wrap break-words border-t border-border/50 bg-muted/20 px-3 py-2 font-mono text-[11px] text-muted-foreground">
          {source}
        </pre>
      ) : null}
    </div>
  );
}
