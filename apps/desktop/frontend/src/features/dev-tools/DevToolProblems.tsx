import { useEffect, useState } from "react";
import { ExternalLink, Loader2, SquareTerminal } from "lucide-react";
import { toast } from "sonner";
import { runInTerminal } from "@/features/chat/runInTerminal";
import { errorMessage } from "@/lib/errorMessage";
import { cn } from "@/lib/utils";
import { BrowserOpenURL, EventsOn } from "../../../wailsjs/runtime/runtime";
import { recheckDevTools, useDevTools, type DevToolProblem } from "./useDevTools";

type DevToolProblemsProps = {
  path: string;
  projectId: string;
  enabled?: boolean;
  /** Which tools' problems to show; all when absent. */
  tools?: string[];
  className?: string;
};

/** Missing tools for git and pull requests, each with a one-click fix. */
export function DevToolProblems({ path, projectId, enabled = true, tools, className }: DevToolProblemsProps) {
  const query = useDevTools(path, enabled);
  const [running, setRunning] = useState<string | null>(null);
  const [fixing, setFixing] = useState<string | null>(null);

  // Check again once the terminal running a fix closes.
  useEffect(() => {
    if (!fixing) return;
    const off = (EventsOn as any)("pty:exit", (ev: { sessionId?: string }) => {
      if (ev?.sessionId !== fixing) return;
      setFixing(null);
      void recheckDevTools(path);
    });
    const onFocus = () => void recheckDevTools(path);
    window.addEventListener("focus", onFocus);
    return () => {
      if (typeof off === "function") off();
      window.removeEventListener("focus", onFocus);
    };
  }, [fixing, path]);

  const all = (query.data ?? []) as DevToolProblem[];
  const shown = tools ? all.filter((p) => tools.includes(p.tool)) : all;
  if (shown.length === 0) return null;

  const fix = async (problem: DevToolProblem) => {
    if (problem.fix.url) {
      BrowserOpenURL(problem.fix.url);
      return;
    }
    if (!problem.fix.command) return;
    setRunning(problem.tool);
    try {
      const id = await runInTerminal({ projectId, cwd: path, name: problem.fix.label, command: problem.fix.command });
      setFixing(id);
    } catch (e) {
      toast.error(errorMessage(e, "Couldn't open a terminal"));
    } finally {
      setRunning(null);
    }
  };

  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      {shown.map((problem) => {
        const Icon = running === problem.tool ? Loader2 : problem.fix.url ? ExternalLink : SquareTerminal;
        return (
          <div key={problem.tool} className="flex items-center gap-2 text-[11.5px]">
            <span className="min-w-0 flex-1 text-muted-foreground">{problem.message}</span>
            <button
              type="button"
              disabled={running !== null}
              onClick={() => void fix(problem)}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-border/70 px-2 py-1 text-foreground transition-colors enabled:hover:bg-accent enabled:hover:text-accent-foreground disabled:opacity-60"
            >
              <Icon className={cn("size-3.5", running === problem.tool && "animate-spin")} />
              {problem.fix.label}
            </button>
          </div>
        );
      })}
    </div>
  );
}
