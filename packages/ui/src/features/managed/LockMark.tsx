import { Lock } from "lucide-react";
import { inkOf } from "@/lib/projectColors";

/** On a session someone else runs: whose it is, in its colour. */
export function LockMark({ owner, color }: { owner: string; color?: string }) {
  return (
    <span className="flex shrink-0" title={`Managed by ${owner}. Ask it to change this.`}>
      <Lock
        className="size-3 text-muted-foreground/70"
        style={color ? { color: inkOf(color) } : undefined}
        aria-label={`Managed by ${owner}`}
      />
    </span>
  );
}
