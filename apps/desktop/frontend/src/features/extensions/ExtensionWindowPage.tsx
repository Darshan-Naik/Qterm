import { useMemo } from "react";
import { ExtensionFrame } from "./ExtensionFrame";
import { useAppExtensions } from "./store";
import { useExtensionRuntime } from "./useExtensionRuntime";

function queryParam(name: string): string {
  if (typeof window === "undefined") return "";
  return new URLSearchParams(window.location.search).get(name) || "";
}

/** Dedicated webview for contributes.windows (opened via ui.openWindow). */
export function ExtensionWindowPage() {
  useExtensionRuntime();
  const extensions = useAppExtensions();
  const extId = queryParam("ext");
  const winId = queryParam("win");

  const target = useMemo(() => {
    const ext = extensions.find((e) => e.id === extId && e.enabled);
    const win = ext?.contributes?.windows?.find((w) => w.id === winId);
    if (!ext || !win) return null;
    return { ext, win };
  }, [extensions, extId, winId]);

  if (!extId || !winId) {
    return <div className="p-4 text-[12.5px] text-muted-foreground">Missing window.</div>;
  }
  if (!target) {
    return (
      <div className="p-4 text-[12.5px] text-muted-foreground">
        Extension window unavailable.
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col bg-background">
      <ExtensionFrame
        extensionId={target.ext.id}
        entry={target.win.entry}
        context={{ window: target.win.id }}
        className="min-h-full flex-1"
        minHeight={120}
      />
    </div>
  );
}
