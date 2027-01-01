import {
  Binoculars,
  Bug,
  ClipboardList,
  Compass,
  Database,
  DraftingCompass,
  FlaskConical,
  Gauge,
  Globe,
  Hammer,
  Layers,
  Lock,
  Microscope,
  PenTool,
  Rocket,
  Scale,
  ScrollText,
  Sparkles,
  Terminal,
  Wrench,
  type LucideIcon,
} from "lucide-react";

export const ROLE_ICONS: Record<string, LucideIcon> = {
  compass: Compass,
  clipboard: ClipboardList,
  drafting: DraftingCompass,
  layers: Layers,
  hammer: Hammer,
  wrench: Wrench,
  terminal: Terminal,
  pen: PenTool,
  binoculars: Binoculars,
  microscope: Microscope,
  scale: Scale,
  flask: FlaskConical,
  bug: Bug,
  gauge: Gauge,
  lock: Lock,
  database: Database,
  globe: Globe,
  scroll: ScrollText,
  rocket: Rocket,
  sparkles: Sparkles,
};

const ICON_BY_NAME: Record<string, string> = {
  lead: "compass",
  orchestrator: "compass",
  planner: "clipboard",
  architect: "drafting",
  builder: "hammer",
  reviewer: "binoculars",
  tester: "flask",
};

export function roleIconKey(role: { name?: string; icon?: string }): string {
  if (role.icon && ROLE_ICONS[role.icon]) return role.icon;
  return ICON_BY_NAME[role.name ?? ""] ?? "sparkles";
}

export function RoleIcon({ role, className }: { role: { name?: string; icon?: string }; className?: string }) {
  const Icon = ROLE_ICONS[roleIconKey(role)];
  return <Icon className={className} />;
}
