import { fileIconUrl } from "@/features/extensions/iconThemePack";
import { useIconPack, useIconScheme } from "@/features/extensions/iconThemes";
import { cn } from "@/lib/utils";
import { getFileIcon } from "./fileIcons";

/** A file's icon: from the icon theme that is on, else the app's own. */
export function FileIcon({ path, className }: { path: string; className?: string }) {
  const pack = useIconPack();
  const scheme = useIconScheme();
  const src = pack && fileIconUrl(pack, path, scheme);
  if (src) return <img src={src} alt="" draggable={false} className={cn("size-3.5 shrink-0 object-contain", className)} />;
  const { Icon, className: color } = getFileIcon(path);
  return <Icon className={cn("size-3.5 shrink-0", color, className)} />;
}
