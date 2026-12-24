import { useMemo } from "react";
import { Loader2 } from "lucide-react";
import { ExtensionFrame } from "./ExtensionFrame";
import { useAppExtensions, useExtensionsReady } from "./store";

function queryParam(name: string): string {
  if (typeof window === "undefined") return "";
  return new URLSearchParams(window.location.search).get(name) || "";
}

/** Dedicated webview for contributes.windows (opened via ui.openWindow). */
export function ExtensionWindowPage() {
  const extensions = useAppExtensions();
  const ready = useExtensionsReady();
  const extId = queryParam("ext");
  const winId = queryParam("win");

  const target = useMemo(() => {
    const ext = extensions.find((e) => e.id === extId && e.enabled);
    const win = ext?.contributes?.windows?.find((w) => w.id === winId);
    if (!ext || !win) return null;
    return { ext, win };
  }, [extensions, extId, winId]);

  if (!extId || !winId) {
    return (
      <div className="h-full bg-background p-4 text-[12.5px] text-muted-foreground">
        Missing window.
      </div>
    );
  }
  if (!ready) {
    return (
      <div className="flex h-full items-center justify-center gap-2 bg-background p-4 text-[12.5px] text-muted-foreground">
        <Loader2 className="size-4 animate-spin" />
        Loading extension…
      </div>
    );
  }
  if (!target) {
    return (
      <div className="h-full bg-background p-4 text-[12.5px] text-muted-foreground">
        Extension window unavailable.
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col bg-background text-foreground">
      <ExtensionFrame
        extensionId={target.ext.id}
        entry={target.win.entry}
        context={{ window: target.win.id }}
        className="flex-1"
        fill
      />
    </div>
  );
}
