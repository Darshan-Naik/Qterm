import { useEffect, useState } from "react";
import {
  Activity,
  Bell,
  Bot,
  Coffee,
  Cpu,
  GitBranch,
  GitPullRequest,
  Globe,
  type LucideIcon,
  type LucideProps,
  Play,
  Plug,
  Puzzle,
  Sparkles,
  SquareTerminal,
  Terminal,
  Zap,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { extensionAssetURL } from "./bots";
import { useAppExtensions, useAssetBase } from "./store";

// Names the shipped extensions and most manifests use, so the bar paints
// without waiting on a lazy icon chunk.
const COMMON: Record<string, LucideIcon> = {
  activity: Activity,
  bell: Bell,
  bot: Bot,
  coffee: Coffee,
  cpu: Cpu,
  "git-branch": GitBranch,
  "git-pull-request": GitPullRequest,
  globe: Globe,
  play: Play,
  plug: Plug,
  puzzle: Puzzle,
  sparkles: Sparkles,
  "square-terminal": SquareTerminal,
  terminal: Terminal,
  zap: Zap,
};

type TDynamic = typeof import("lucide-react/dynamic");
let dynamicModule: Promise<TDynamic> | null = null;

function loadDynamic(): Promise<TDynamic> {
  dynamicModule ??= import("lucide-react/dynamic");
  return dynamicModule;
}

/** "GitPullRequest", "gitPullRequest" and "git_pull_request" all mean "git-pull-request". */
export function iconKey(name: string): string {
  return name
    .trim()
    .replace(/([a-z0-9])([A-Z])/g, "$1-$2")
    .replace(/[\s_]+/g, "-")
    .toLowerCase();
}

function LazyIcon({ name, ...props }: LucideProps & { name: string }) {
  const [mod, setMod] = useState<TDynamic | null>(null);
  useEffect(() => {
    let alive = true;
    void loadDynamic().then((m) => alive && setMod(m));
    return () => {
      alive = false;
    };
  }, []);
  if (!mod) return <span aria-hidden className={props.className} />;
  // Unknown names fall back to the plug, so a typo reads as "an extension".
  if (!mod.iconNames.includes(name as never)) return <Plug {...props} />;
  return (
    <mod.DynamicIcon
      name={name as never}
      fallback={() => <span aria-hidden className={props.className} />}
      {...props}
    />
  );
}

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
  const key = iconKey(icon || "plug");
  const Common = COMMON[key];
  if (Common) return <Common aria-hidden className={cn("shrink-0", className)} />;
  return <LazyIcon name={key} aria-hidden className={cn("shrink-0", className)} />;
}
