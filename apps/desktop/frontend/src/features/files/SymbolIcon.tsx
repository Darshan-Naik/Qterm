import { Box, Braces, Hash, Sigma, Type, Variable, Wrench, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import type { OutlineKind } from "@/lib/fileOutline";

const LOOK: Record<OutlineKind, { Icon: LucideIcon; className: string }> = {
  function: { Icon: Sigma, className: "text-status-running" },
  method: { Icon: Sigma, className: "text-status-running" },
  class: { Icon: Box, className: "text-status-waiting" },
  interface: { Icon: Braces, className: "text-primary" },
  type: { Icon: Type, className: "text-status-success" },
  enum: { Icon: Hash, className: "text-status-waiting" },
  const: { Icon: Variable, className: "text-status-running" },
  property: { Icon: Wrench, className: "text-muted-foreground" },
  heading: { Icon: Hash, className: "text-muted-foreground" },
};

/** What a name in a file is: a function, a class, a heading. */
export function SymbolIcon({ kind, className }: { kind: OutlineKind; className?: string }) {
  const { Icon, className: tone } = LOOK[kind] ?? LOOK.const;
  return <Icon className={cn("size-3.5 shrink-0", tone, className)} />;
}
