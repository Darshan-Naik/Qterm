import { useEffect, useMemo, useRef, useState } from "react";
import { useRootDark } from "@/lib/rootAttrs";
import { useActiveExtensionTheme } from "./themes";
import { useUI } from "@/store/ui";
import { CallAppExtension } from "./api";
import { addFrame } from "./frames";
import { useAssetBase, useExtensionsReady } from "./store";
import { MESSAGE_MARKER } from "./types";

type FrameMessage = {
  __qterm?: boolean;
  type?: string;
  callId?: string | number;
  method?: string;
  params?: unknown;
  height?: number;
};

const THEME_TOKENS = [
  "background",
  "foreground",
  "card",
  "card-foreground",
  "popover",
  "popover-foreground",
  "primary",
  "primary-foreground",
  "secondary",
  "secondary-foreground",
  "muted",
  "muted-foreground",
  "accent",
  "accent-foreground",
  "destructive",
  "destructive-foreground",
  "border",
  "input",
  "ring",
  "sidebar",
  "sidebar-foreground",
  "sidebar-border",
  "sidebar-accent",
  "panel",
  "rail",
  "chat",
  "chat-user",
  "chat-user-foreground",
  "chat-assistant",
  "composer",
  "font-sans",
  "font-mono",
  "radius",
] as const;

/** `id` is a built-in theme or an extension theme's key, over the built-in `mode`. */
function themePayload(id: string, mode: string, dark: boolean) {
  const tokens: Record<string, string> = {};
  if (typeof document !== "undefined") {
    const style = getComputedStyle(document.documentElement);
    for (const name of THEME_TOKENS) {
      const value = style.getPropertyValue(`--${name}`).trim();
      if (value) tokens[name] = value;
    }
  }
  return {
    id,
    scheme: dark ? "dark" : "light",
    dark,
    mode,
    tokens,
  };
}

export function ExtensionFrame({
  extensionId,
  entry,
  context,
  className,
  onHeight,
  minHeight = 80,
  fill = false,
}: {
  extensionId: string;
  entry: string;
  context?: Record<string, unknown>;
  className?: string;
  onHeight?: (height: number) => void;
  minHeight?: number;
  fill?: boolean;
}) {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const theme = useUI((s) => s.theme);
  const { url, token } = useAssetBase();
  const ready = useExtensionsReady();
  const [height, setHeight] = useState(minHeight);
  const [loaded, setLoaded] = useState(false);
  const contextRef = useRef(context);
  contextRef.current = context;
  const extensionTheme = useActiveExtensionTheme();
  const dark = useRootDark();
  const readTheme = () => themePayload(extensionTheme?.key ?? theme, theme, dark);
  const readThemeRef = useRef(readTheme);
  readThemeRef.current = readTheme;

  const scheme = dark ? "dark" : "light";
  const schemeRef = useRef(scheme);
  schemeRef.current = scheme;

  const src = useMemo(() => {
    if (!url || !extensionId || !entry) return "";
    const path = `${url}/ext/${encodeURIComponent(extensionId)}/${entry.replace(/^\//, "")}`;
    const sep = path.includes("?") ? "&" : "?";
    const params = new URLSearchParams();
    if (token) params.set("token", token);
    params.set("scheme", schemeRef.current);
    return `${path}${sep}${params.toString()}`;
  }, [url, token, extensionId, entry]);

  useEffect(() => {
    setLoaded(false);
  }, [src]);

  const post = (data: Record<string, unknown>) => {
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
    win.postMessage({ [MESSAGE_MARKER]: true, ...data }, "*");
  };

  // Events from the app and the extension's own script (views.post).
  useEffect(
    () =>
      addFrame({
        extensionId,
        post: (data) =>
          iframeRef.current?.contentWindow?.postMessage({ [MESSAGE_MARKER]: true, ...data }, "*"),
      }),
    [extensionId],
  );

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.source !== iframeRef.current?.contentWindow) return;
      const data = event.data as FrameMessage;
      if (!data || data.__qterm !== true) return;

      if (data.type === "hello") {
        post({
          type: "init",
          context: contextRef.current || {},
          theme: readThemeRef.current(),
        });
        setLoaded(true);
        return;
      }

      if (data.type === "resize") {
        const next = Math.max(minHeight, Math.ceil(Number(data.height) || minHeight));
        setHeight(next);
        onHeight?.(next);
        return;
      }

      if (
        data.type === "call" &&
        data.callId !== undefined &&
        data.callId !== null &&
        data.callId !== "" &&
        data.method
      ) {
        const callId = data.callId;
        void (async () => {
          try {
            const paramsJSON =
              data.params === undefined ? "{}" : JSON.stringify(data.params ?? {});
            const res = await CallAppExtension(extensionId, data.method!, paramsJSON);
            post({
              type: "result",
              callId,
              ok: !!res?.ok,
              result: res?.result,
              error: res?.error,
            });
          } catch (e: unknown) {
            post({
              type: "result",
              callId,
              ok: false,
              error: e instanceof Error ? e.message : String(e || "Call failed"),
            });
          }
        })();
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [extensionId, minHeight, onHeight]);

  useEffect(() => {
    // Computed tokens are read on the next frame, once the new theme is on.
    const raf = requestAnimationFrame(() => post({ type: "theme", theme: readThemeRef.current() }));
    return () => cancelAnimationFrame(raf);
  }, [theme, extensionTheme, dark]);

  useEffect(() => {
    post({ type: "context", context: context || {} });
  }, [context]);

  if (!src) {
    return (
      <div className={className} style={fill ? { height: "100%" } : { minHeight }}>
        <div className="px-3 py-4 text-[12px] text-muted-foreground">
          {ready ? "Extension assets unavailable." : "Loading extension…"}
        </div>
      </div>
    );
  }

  return (
    <div
      className={className}
      style={{
        position: "relative",
        height: fill ? "100%" : height,
        minHeight: fill ? undefined : minHeight,
        width: "100%",
        background: "transparent",
        overflow: "hidden",
      }}
    >
      <iframe
        ref={iframeRef}
        title={`${extensionId}:${entry}`}
        src={src}
        onLoad={() => setLoaded(true)}
        style={{
          position: "absolute",
          inset: 0,
          display: "block",
          width: "100%",
          height: "100%",
          border: 0,
          background: "transparent",
          colorScheme: scheme,
          opacity: loaded ? 1 : 0,
          transition: "opacity 120ms ease-out",
        }}
        sandbox="allow-scripts allow-same-origin allow-forms"
      />
    </div>
  );
}
