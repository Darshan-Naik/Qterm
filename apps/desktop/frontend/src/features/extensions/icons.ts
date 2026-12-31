import { createElement, forwardRef, useSyncExternalStore } from "react";
import {
  Activity,
  Bell,
  Bot,
  Building2,
  Coffee,
  Cpu,
  GitBranch,
  GitPullRequest,
  Globe,
  Icon,
  Play,
  Plug,
  Puzzle,
  Sparkles,
  SquareTerminal,
  Terminal,
  Zap,
  type LucideIcon,
} from "lucide-react";
import { iconComponentName } from "./iconName";

// The Lucide icons extensions name. Any name may turn up, so the whole catalog
// ships with the app, in a file of its own that is read once an extension asks
// for one that isn't here.

type Catalog = Record<string, unknown>;

// What the shipped extensions and most manifests use, there from the first frame.
const COMMON: Catalog = {
  Activity,
  Bell,
  Bot,
  Building2,
  Coffee,
  Cpu,
  GitBranch,
  GitPullRequest,
  Globe,
  Play,
  Plug,
  Puzzle,
  Sparkles,
  SquareTerminal,
  Terminal,
  Zap,
};

let catalog: Catalog | null = null;
let loading: Promise<void> | null = null;
const listeners = new Set<() => void>();

function loadCatalog() {
  loading ??= import("./iconCatalog").then(
    (all) => {
      catalog = all;
      for (const l of listeners) l();
    },
    () => {
      // Asked for again by the next icon.
      loading = null;
    },
  );
}

function subscribe(onChange: () => void): () => void {
  listeners.add(onChange);
  return () => {
    listeners.delete(onChange);
  };
}

const getCatalog = () => catalog;

// Unknown names fall back to the plug, so a typo reads as "an extension" rather
// than as nothing. `Icon` is Lucide's blank for making icons, not one of them.
function iconIn(all: Catalog, name: string): LucideIcon {
  const found = name === "Icon" ? null : all[name];
  return (found && typeof found === "object" ? found : Plug) as LucideIcon;
}

// Drawn until the catalog is in: nothing, in the space the icon will take.
const waiting = new Map<string, LucideIcon>();

function waitingIcon(name: string): LucideIcon {
  const made = waiting.get(name);
  if (made) return made;
  const Waiting: LucideIcon = forwardRef((props, ref) => {
    const all = useSyncExternalStore(subscribe, getCatalog, getCatalog);
    return all
      ? createElement(iconIn(all, name), { ...props, ref })
      : createElement(Icon, { ...props, ref, iconNode: [] });
  });
  Waiting.displayName = name;
  waiting.set(name, Waiting);
  return Waiting;
}

/** The Lucide icon a manifest names, as a component that can be drawn at once. */
export function extensionLucideIcon(name: string | undefined): LucideIcon {
  if (!name) return Plug;
  // An image of the extension's own, where only an icon can be drawn.
  if (name.includes(".")) return Puzzle;
  const component = iconComponentName(name);
  if (component in COMMON) return COMMON[component] as LucideIcon;
  if (catalog) return iconIn(catalog, component);
  loadCatalog();
  return waitingIcon(component);
}
