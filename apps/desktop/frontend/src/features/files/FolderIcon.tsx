import { folderIconUrl } from "@/features/extensions/iconThemePack";
import { useIconPack, useIconScheme } from "@/features/extensions/iconThemes";
import { cn } from "@/lib/utils";
import { getFolderIcon } from "./fileIcons";

/** A folder's icon: from the icon theme that is on, else the app's own. */
export function FolderIcon({ path, open, className }: { path: string; open: boolean; className?: string }) {
  const pack = useIconPack();
  const scheme = useIconScheme();
  const src = pack && folderIconUrl(pack, path, open, scheme);
  if (src) return <img src={src} alt="" draggable={false} className={cn("size-3.5 shrink-0 object-contain", className)} />;
  const { Icon, className: color } = getFolderIcon(open, path);
  return <Icon className={cn("size-3.5 shrink-0", color, className)} />;
}
