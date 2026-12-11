import { useEffect, useRef, useState } from "react";
import { useUI } from "@/store/ui";
import { CallAppExtension } from "./api";
import { getAssetBase } from "./store";
import { MESSAGE_MARKER } from "./types";

type FrameMessage = {
  __qterm?: boolean;
  type?: string;
  callId?: string;
  method?: string;
  params?: unknown;
  height?: number;
};

function themePayload(theme: string) {
  return {
    mode: theme,
    dark: theme === "dark" || theme === "modern-dark" || theme === "system",
  };
}

export function ExtensionFrame({
  extensionId,
  entry,
  context,
  className,
  onHeight,
  minHeight = 80,
}: {
  extensionId: string;
  entry: string;
  context?: Record<string, unknown>;
  className?: string;
  onHeight?: (height: number) => void;
  minHeight?: number;
}) {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const theme = useUI((s) => s.theme);
  const [src, setSrc] = useState("");
  const [height, setHeight] = useState(minHeight);
  const contextRef = useRef(context);
  contextRef.current = context;

  useEffect(() => {
    const { url, token } = getAssetBase();
    if (!url || !extensionId || !entry) {
      setSrc("");
      return;
    }
    const path = `${url}/ext/${encodeURIComponent(extensionId)}/${entry.replace(/^\//, "")}`;
    const sep = path.includes("?") ? "&" : "?";
    setSrc(token ? `${path}${sep}token=${encodeURIComponent(token)}` : path);
  }, [extensionId, entry]);

  const post = (data: Record<string, unknown>) => {
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
    win.postMessage({ [MESSAGE_MARKER]: true, ...data }, "*");
  };

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.source !== iframeRef.current?.contentWindow) return;
      const data = event.data as FrameMessage;
      if (!data || data.__qterm !== true) return;

      if (data.type === "hello") {
        post({
          type: "init",
          context: contextRef.current || {},
          theme: themePayload(theme),
        });
        return;
      }

      if (data.type === "resize") {
        const next = Math.max(minHeight, Math.ceil(Number(data.height) || minHeight));
        setHeight(next);
        onHeight?.(next);
        return;
      }

      if (data.type === "call" && data.callId && data.method) {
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
  }, [extensionId, theme, minHeight, onHeight]);

  useEffect(() => {
    post({ type: "theme", theme: themePayload(theme) });
  }, [theme]);

  useEffect(() => {
    post({ type: "context", context: context || {} });
  }, [context]);

  if (!src) {
    return (
      <div
        className={className}
        style={{ minHeight }}
      >
        <div className="px-3 py-4 text-[12px] text-muted-foreground">Extension assets unavailable.</div>
      </div>
    );
  }

  return (
    <iframe
      ref={iframeRef}
      title={`${extensionId}:${entry}`}
      src={src}
      className={className}
      style={{ height, minHeight, width: "100%", border: 0, background: "transparent" }}
      sandbox="allow-scripts allow-same-origin allow-forms"
    />
  );
}
