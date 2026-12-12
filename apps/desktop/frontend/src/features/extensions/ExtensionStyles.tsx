import { useEffect } from "react";
import { useAppExtensions, useAssetBase } from "./store";

const STYLE_ATTR = "data-qterm-ext-style";

/** Injects contributes.styles link tags for the given scope (default: app). */
export function ExtensionStyles({ scope = "app" }: { scope?: string }) {
  const extensions = useAppExtensions();
  const { url, token } = useAssetBase();

  useEffect(() => {
    if (!url) return;
    const keep = new Set<string>();

    for (const ext of extensions) {
      if (!ext.enabled) continue;
      for (const style of ext.contributes?.styles || []) {
        const windows = style.windows || [];
        if (windows.length && !windows.includes(scope)) continue;
        const hrefBase = `${url}/ext/${encodeURIComponent(ext.id)}/${style.file.replace(/^\//, "")}`;
        const href = token
          ? `${hrefBase}${hrefBase.includes("?") ? "&" : "?"}token=${encodeURIComponent(token)}`
          : hrefBase;
        const key = `${ext.id}:${style.file}:${scope}`;
        keep.add(key);
        let link: HTMLLinkElement | null = null;
        for (const el of Array.from(document.head.querySelectorAll(`link[${STYLE_ATTR}]`))) {
          if (el.getAttribute(STYLE_ATTR) === key) {
            link = el as HTMLLinkElement;
            break;
          }
        }
        if (!link) {
          link = document.createElement("link");
          link.rel = "stylesheet";
          link.setAttribute(STYLE_ATTR, key);
          document.head.appendChild(link);
        }
        if (link.getAttribute("href") !== href) link.setAttribute("href", href);
      }
    }

    for (const el of Array.from(document.head.querySelectorAll(`link[${STYLE_ATTR}]`))) {
      const key = el.getAttribute(STYLE_ATTR) || "";
      if (!keep.has(key)) el.remove();
    }
  }, [extensions, scope, url, token]);

  return null;
}
