import { Network } from "lucide-react";
import { cn } from "@/lib/utils";
import type { BotRun, BotRunLook } from "./runs";

/** The mark before what a bot runs in a project: a dot for a session, the team's own for a team. */
export function BotRunMark({ run, look }: { run: BotRun; look: BotRunLook }) {
  const colour = look.color ? { color: look.color } : undefined;
  if (run.team) {
    return (
      <Network aria-hidden style={colour} className={cn("-mx-[3px] size-3 shrink-0", !look.color && "text-muted-foreground")} />
    );
  }
  return (
    <span
      aria-hidden
      style={colour}
      className={cn(
        "size-1.5 shrink-0 rounded-full bg-current",
        !look.color && "text-muted-foreground/50",
        look.live && !look.needsYou && "motion-safe:animate-pulse"
      )}
    />
  );
}
