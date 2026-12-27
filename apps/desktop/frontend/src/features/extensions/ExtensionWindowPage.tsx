import { useMemo } from "react";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { ExtensionBoundary } from "./ExtensionBoundary";
import { ExtensionFrame } from "./ExtensionFrame";
import { useActiveExtensions, useExtensionsReady } from "./store";

function queryParam(name: string): string {
  if (typeof window === "undefined") return "";
  return new URLSearchParams(window.location.search).get(name) || "";
}

// What ui.openWindow was given, for the page.
const windowParams = ((): Record<string, unknown> => {
  try {
    const params: unknown = JSON.parse(queryParam("params") || "{}");
    return params && typeof params === "object" ? (params as Record<string, unknown>) : {};
  } catch {
    return {};
  }
})();

/** Dedicated webview for contributes.windows (opened via ui.openWindow). */
export function ExtensionWindowPage() {
  const extensions = useActiveExtensions();
  const ready = useExtensionsReady();
  const extId = queryParam("ext");
  const winId = queryParam("win");

  const target = useMemo(() => {
    const ext = extensions.find((e) => e.id === extId);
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
    <div className={cn("relative h-full text-foreground", !target.win.transparent && "bg-background")}>
      {/* A frameless window has no title bar to drag it by; a strip the
          page can't cover stands in for one. */}
      {target.win.frame === false ? <div className="titlebar-drag absolute inset-x-0 top-0 z-10 h-5" /> : null}
      <ExtensionBoundary extensionId={target.ext.id}>
        <ExtensionFrame
          extensionId={target.ext.id}
          entry={target.win.entry}
          kind="window"
          viewId={target.win.id}
          title={target.win.title}
          params={windowParams}
        />
      </ExtensionBoundary>
    </div>
  );
}
