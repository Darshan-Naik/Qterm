import { useEffect, useMemo, useState } from "react";
import { cn } from "@/lib/utils";

const BLOCKED_TAGS = new Set([
  "script",
  "foreignobject",
  "iframe",
  "object",
  "embed",
  "link",
  "meta",
  "base",
  "audio",
  "video",
]);

const URL_ATTRS = new Set(["href", "xlink:href", "src", "action", "formaction"]);

function isUnsafeUrl(value: string): boolean {
  const normalized = value.replace(/[\u0000-\u0020]+/g, "").toLowerCase();
  return (
    normalized.startsWith("javascript:") ||
    normalized.startsWith("vbscript:") ||
    normalized.startsWith("data:text/html")
  );
}

/**
 * Sanitize raw SVG markup by removing active elements, event handlers, and
 * scriptable URLs before rendering.
 */
export function sanitizeSvg(
  source: string,
): { ok: true; svg: string } | { ok: false; error: string } {
  const trimmed = source.trim();
  if (!trimmed) return { ok: false, error: "Empty SVG file" };

  if (typeof DOMParser === "undefined" || typeof XMLSerializer === "undefined") {
    // Fallback string sanitizer for non-DOM environments (e.g. unit tests).
    if (!/<svg[\s>]/i.test(trimmed)) return { ok: false, error: "Not a valid SVG document" };
    let cleaned = trimmed
      .replace(/<(script|foreignObject|iframe|object|embed)\b[\s\S]*?<\/\1>/gi, "")
      .replace(/<(script|foreignObject|iframe|object|embed|link|meta|base)\b[^>]*\/?>/gi, "")
      .replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "")
      .replace(/\s+(?:xlink:)?href\s*=\s*(?:"\s*javascript:[^"]*"|'\s*javascript:[^']*')/gi, "");
    if (!/\bxmlns\s*=/i.test(cleaned)) {
      cleaned = cleaned.replace(/<svg\b/i, '<svg xmlns="http://www.w3.org/2000/svg"');
    }
    return { ok: true, svg: cleaned };
  }

  const doc = new DOMParser().parseFromString(trimmed, "image/svg+xml");
  if (doc.querySelector("parsererror")) {
    return { ok: false, error: "Invalid SVG markup" };
  }
  const root = doc.documentElement;
  if (!root || root.localName.toLowerCase() !== "svg") {
    return { ok: false, error: "Not a valid SVG document" };
  }
  if (!root.getAttribute("xmlns")) {
    root.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  }

  const scrub = (el: Element) => {
    for (const child of Array.from(el.children)) {
      if (BLOCKED_TAGS.has(child.localName.toLowerCase())) {
        child.remove();
      } else {
        scrub(child);
      }
    }
    for (const attr of Array.from(el.attributes)) {
      const name = attr.name.toLowerCase();
      if (name.startsWith("on") || (URL_ATTRS.has(name) && isUnsafeUrl(attr.value))) {
        el.removeAttribute(attr.name);
      }
    }
  };
  scrub(root);

  return { ok: true, svg: new XMLSerializer().serializeToString(root) };
}

/** Centered SVG preview on a neutral checkerboard frame; click toggles actual size. */
export function SvgPreview({ source, name }: { source: string; name: string }) {
  const [actual, setActual] = useState(false);
  const [dims, setDims] = useState<{ w: number; h: number } | null>(null);
  const sanitized = useMemo(() => sanitizeSvg(source), [source]);
  const [blobUrl, setBlobUrl] = useState<string | null>(null);

  useEffect(() => {
    setDims(null);
    if (!sanitized.ok) {
      setBlobUrl(null);
      return;
    }
    const url = URL.createObjectURL(
      new Blob([sanitized.svg], { type: "image/svg+xml;charset=utf-8" }),
    );
    setBlobUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [sanitized]);

  if (!sanitized.ok) {
    return (
      <div className="flex h-full items-center justify-center px-4 text-center text-xs text-destructive">
        {sanitized.error}
      </div>
    );
  }

  return (
    <div className="relative flex h-full min-h-0 w-full flex-col">
      <div
        className={cn(
          "flex h-full min-h-0 w-full flex-1 overflow-auto p-6",
          actual ? "items-start justify-start" : "items-center justify-center",
        )}
      >
        <div
          className="inline-flex items-center justify-center rounded-md border border-border/60 p-4"
          style={{
            backgroundImage:
              "conic-gradient(var(--muted) 25%, transparent 0 50%, var(--muted) 0 75%, transparent 0)",
            backgroundSize: "16px 16px",
          }}
        >
          {blobUrl ? (
            <img
              src={blobUrl}
              alt={name}
              draggable={false}
              onLoad={(e) => {
                const w = e.currentTarget.naturalWidth;
                const h = e.currentTarget.naturalHeight;
                if (w > 0 && h > 0) setDims({ w, h });
              }}
              onClick={() => setActual((v) => !v)}
              className={cn(
                actual
                  ? "max-w-none cursor-zoom-out"
                  : "max-h-[70vh] max-w-full cursor-zoom-in object-contain",
              )}
            />
          ) : null}
        </div>
      </div>
      {dims ? (
        <span className="pointer-events-none absolute bottom-2 right-3 rounded bg-background/80 px-1.5 py-0.5 text-[10px] tabular-nums text-muted-foreground backdrop-blur-sm">
          {dims.w} × {dims.h}
        </span>
      ) : null}
    </div>
  );
}
