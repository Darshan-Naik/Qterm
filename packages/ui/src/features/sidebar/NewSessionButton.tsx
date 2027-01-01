import { useState, type ButtonHTMLAttributes } from "react";
import { Loader2, Plus } from "lucide-react";
import { startAgentChat } from "@/lib/sessions";
import { cn } from "@/lib/utils";

/**
 * The + at the end of a row. On another computer a session can take seconds to be
 * there, so it turns until it is, in view wherever the pointer went, and a second
 * press doesn't start a second one.
 */
export function NewSessionButton({
  projectId,
  cwd,
  iconClass,
  className,
  ...props
}: { projectId: string; cwd?: string; iconClass: string } & ButtonHTMLAttributes<HTMLButtonElement>) {
  const [starting, setStarting] = useState(false);
  return (
    <button
      type="button"
      tabIndex={-1}
      aria-busy={starting}
      disabled={starting}
      onClick={(e) => {
        e.stopPropagation();
        setStarting(true);
        void startAgentChat(projectId, cwd ? { cwd } : undefined).finally(() => setStarting(false));
      }}
      className={cn(className, starting && "opacity-100")}
      {...props}
    >
      {starting ? <Loader2 className={cn(iconClass, "animate-spin")} /> : <Plus className={iconClass} />}
    </button>
  );
}
