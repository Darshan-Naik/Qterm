import { Play, SquareTerminal } from "lucide-react";
import { useIsScriptTerminal } from "@/features/run-script/scriptPrefs";

/** A terminal of the bottom panel: one a script runs in is told apart from a plain shell. */
export function TerminalIcon({ id, className }: { id: string; className?: string }) {
  const Icon = useIsScriptTerminal(id) ? Play : SquareTerminal;
  return <Icon className={className} />;
}
