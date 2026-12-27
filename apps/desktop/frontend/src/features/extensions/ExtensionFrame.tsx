import { useEffect, useMemo, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { viewportRect } from "@/lib/viewportRect";
import { CallAppExtension } from "./api";
import { addFrame } from "./frames";
import { useFrameTheme } from "./frameTheme";
import { framePoint, pageContext, type ExtensionPageKind } from "./pageContext";
import { useAppExtensions, useAssetBase, useExtensionsReady } from "./store";
import { extensionAssetUrl } from "./themeTokens";
import { MESSAGE_MARKER } from "./types";

type FrameMessage = {
  __qterm?: boolean;
  type?: string;
  callId?: string | number;
  method?: string;
  params?: unknown;
  height?: number;
};

const NO_PARAMS = {};

/**
 * One page of an extension's, in a sandboxed frame that fills its box. Which
 * extension is asking is decided here, by the frame a message came from,
 * never by what the message says.
 */
export function ExtensionFrame({
  extensionId,
  entry,
  kind,
  viewId,
  title,
  params = NO_PARAMS,
  onHeight,
  className,
}: {
  extensionId: string;
  /** The page, relative to the extension's folder. */
  entry: string;
  kind: ExtensionPageKind;
  /** Which of the extension's contributions this is, as its manifest names it. */
  viewId: string;
  title: string;
  /** Handed to the page as `qterm.context.params`, and again when it changes. */
  params?: Record<string, unknown>;
  /** The page saying how tall it wants to be. */
  onHeight?: (height: number) => void;
  className?: string;
}) {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const { url, token } = useAssetBase();
  const ready = useExtensionsReady();
  const rev = useAppExtensions().find((e) => e.id === extensionId)?.rev ?? 0;
  const theme = useFrameTheme();
  const themeRef = useRef(theme);
  themeRef.current = theme;
  const onHeightRef = useRef(onHeight);
  onHeightRef.current = onHeight;

  // By value: callers build `params` inline, and a new object each render
  // must not look like new context to the page.
  const paramsKey = JSON.stringify(params);
  const context = useMemo(
    () => pageContext({ extensionId, viewId, kind, params: JSON.parse(paramsKey) as Record<string, unknown> }),
    [extensionId, viewId, kind, paramsKey],
  );
  const contextRef = useRef(context);
  const greeted = useRef(false);
  const [loaded, setLoaded] = useState(false);

  const src = useMemo(() => {
    const page = extensionAssetUrl(url, token, extensionId, entry, rev);
    // The scheme it starts in, before the theme reaches it.
    return page && `${page}${page.includes("?") ? "&" : "?"}scheme=${themeRef.current.scheme}`;
  }, [url, token, extensionId, entry, rev]);

  useEffect(() => {
    // A new address is a new page to greet.
    greeted.current = false;
    setLoaded(false);
    const post = (data: Record<string, unknown>) =>
      iframeRef.current?.contentWindow?.postMessage({ [MESSAGE_MARKER]: true, ...data }, "*");

    const call = async (data: FrameMessage) => {
      let given = data.params ?? {};
      // Only here is it known where in the window the page sits.
      const at = data.method === "ui.showMenu" ? (given as { x?: unknown; y?: unknown }) : null;
      const frame = iframeRef.current;
      if (at && frame && typeof at.x === "number" && typeof at.y === "number") {
        given = { ...at, ...framePoint({ x: at.x, y: at.y }, viewportRect(frame), frame.offsetWidth) };
      }
      try {
        const res = await CallAppExtension(extensionId, String(data.method), JSON.stringify(given));
        post({ type: "result", callId: data.callId, ok: !!res?.ok, result: res?.result, error: res?.error });
      } catch (e) {
        post({
          type: "result",
          callId: data.callId,
          ok: false,
          error: e instanceof Error ? e.message : String(e || "The call failed."),
        });
      }
    };

    const onMessage = (event: MessageEvent) => {
      if (!iframeRef.current || event.source !== iframeRef.current.contentWindow) return;
      const data = event.data as FrameMessage | null;
      if (!data || data.__qterm !== true) return;
      if (data.type === "hello") {
        greeted.current = true;
        post({ type: "init", context: contextRef.current, theme: themeRef.current.read() });
        setLoaded(true);
      } else if (data.type === "resize") {
        if (typeof data.height === "number" && Number.isFinite(data.height)) {
          onHeightRef.current?.(Math.max(0, Math.ceil(data.height)));
        }
      } else if (data.type === "call" && data.callId != null && data.callId !== "" && data.method) {
        void call(data);
      }
    };
    window.addEventListener("message", onMessage);
    // Events from the app and the extension's own script (views.post).
    const removeFrame = addFrame({ extensionId, post });
    return () => {
      window.removeEventListener("message", onMessage);
      removeFrame();
    };
  }, [extensionId, src]);

  const tell = (data: Record<string, unknown>) => {
    if (!greeted.current) return;
    iframeRef.current?.contentWindow?.postMessage({ [MESSAGE_MARKER]: true, ...data }, "*");
  };

  useEffect(() => {
    // Computed tokens are read on the next frame, once the new theme is on.
    const raf = requestAnimationFrame(() => tell({ type: "theme", theme: theme.read() }));
    return () => cancelAnimationFrame(raf);
  }, [theme]);

  useEffect(() => {
    contextRef.current = context;
    tell({ type: "context", context });
  }, [context]);

  if (!src) {
    return (
      <div className={cn("size-full px-3 py-4 text-[12px] text-muted-foreground", className)}>
        {ready ? "Extension assets unavailable." : "Loading extension…"}
      </div>
    );
  }

  return (
    <iframe
      ref={iframeRef}
      title={title}
      src={src}
      onLoad={() => setLoaded(true)}
      // Faded in: a frame shows its own blank page until the first paint.
      className={cn(
        "block size-full border-0 bg-transparent transition-opacity duration-100 ease-out",
        loaded ? "opacity-100" : "opacity-0",
        className,
      )}
      style={{ colorScheme: theme.scheme }}
      sandbox="allow-scripts allow-same-origin allow-forms"
    />
  );
}
