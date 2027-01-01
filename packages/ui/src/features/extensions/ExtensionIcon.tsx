import { cn } from "@/lib/utils";
import { extensionAssetURL } from "./bots";
import { extensionLucideIcon } from "./icons";
import { useAppExtensions, useAssetBase } from "./store";

/** An extension's icon: a Lucide name ("cpu") or one of its own files ("icon.svg"). */
export function ExtensionIcon({
  extensionId,
  icon,
  className,
}: {
  extensionId: string;
  icon?: string;
  className?: string;
}) {
  useAssetBase();
  const rev = useAppExtensions().find((e) => e.id === extensionId)?.rev;
  if (icon?.includes(".")) {
    const src = extensionAssetURL(extensionId, icon, rev);
    if (!src) return <span aria-hidden className={cn("shrink-0", className)} />;
    return (
      <img src={src} alt="" draggable={false} className={cn("shrink-0 object-contain", className)} />
    );
  }
  const Glyph = extensionLucideIcon(icon);
  return <Glyph aria-hidden className={cn("shrink-0", className)} />;
}
