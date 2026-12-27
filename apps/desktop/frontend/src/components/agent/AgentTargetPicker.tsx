import { useCallback, useEffect, useMemo, useState } from "react";
import { Check, ChevronDown, Plus } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { projectAccent } from "@/lib/projectColors";
import { createAgentChat, focusSession, isUnbound } from "@/lib/sessions";
import { cn } from "@/lib/utils";
import { workingSessionId } from "@/lib/workingSession";
import { useUI, type ProjectInfo, type SessionInfo } from "@/store/ui";

export type AgentTarget = "new" | string;

export function isEligibleAgentSession(session: SessionInfo, projectId?: string): boolean {
  if (session.createdBy === "terminal-panel") return false;
  if (session.botId) return false;
  const isAgent = session.kind === "agent" || Boolean(session.adapterId) || Boolean(session.agentCli);
  if (!isAgent) return false;
  if (projectId === undefined) return true;
  const sessionUnbound = isUnbound(session.projectId);
  const targetUnbound = isUnbound(projectId);
  if (targetUnbound) return sessionUnbound;
  return session.projectId === projectId;
}

function normalizePath(p: string): string {
  return p.replace(/\/+$/, "");
}

/** Resolve the project whose root matches or contains a repo/worktree path. */
export function findProjectIdForPath(projects: readonly ProjectInfo[], repoPath?: string): string {
  const target = normalizePath((repoPath ?? "").trim());
  if (!target) return "";
  let bestId = "";
  let bestLen = -1;
  for (const project of projects) {
    const root = normalizePath(project.path);
    if (!root) continue;
    if (target === root || target.startsWith(`${root}/`)) {
      if (root.length > bestLen) {
        bestId = project.id;
        bestLen = root.length;
      }
    }
  }
  return bestId;
}

/**
 * Tracks which agent session (or "new") should receive a hand-off, defaulting
 * to the focused session if it is in the project, else the latest session in
 * that project, else "new".
 */
export function useAgentTarget(initialProjectId: string) {
  const sessions = useUI((s) => s.sessions);
  const focusedSessionId = useUI(workingSessionId);

  const [targetProjectId, setTargetProjectIdState] = useState(initialProjectId);
  const [target, setTargetState] = useState<AgentTarget>("new");
  const [touched, setTouched] = useState(false);

  useEffect(() => {
    setTargetProjectIdState(initialProjectId);
    setTouched(false);
  }, [initialProjectId]);

  const candidates = useMemo(
    () => sessions.filter((s) => isEligibleAgentSession(s, targetProjectId)),
    [sessions, targetProjectId]
  );

  useEffect(() => {
    if (touched) {
      if (target !== "new" && !candidates.some((s) => s.id === target)) {
        setTargetState(candidates[candidates.length - 1]?.id ?? "new");
      }
      return;
    }
    const focused = candidates.find((s) => s.id === focusedSessionId);
    if (focused) {
      setTargetState(focused.id);
    } else if (candidates.length > 0) {
      setTargetState(candidates[candidates.length - 1].id);
    } else {
      setTargetState("new");
    }
  }, [candidates, focusedSessionId, target, touched]);

  const setTargetProjectId = useCallback((nextProjectId: string) => {
    setTargetProjectIdState(nextProjectId);
    setTouched(false);
  }, []);

  const setTarget = useCallback((next: AgentTarget) => {
    setTargetState(next);
    setTouched(true);
  }, []);

  const currentSession = useMemo(
    () => (target === "new" ? null : candidates.find((s) => s.id === target) ?? null),
    [candidates, target]
  );

  const resolveSession = useCallback(
    async (opts?: { cwd?: string }): Promise<SessionInfo> => {
      if (currentSession) {
        await focusSession(currentSession.id, { mode: "pinned" });
        return currentSession;
      }
      return createAgentChat(isUnbound(targetProjectId) ? "" : targetProjectId, {
        view: "chat",
        cwd: opts?.cwd,
      });
    },
    [currentSession, targetProjectId]
  );

  return {
    targetProjectId,
    setTargetProjectId,
    target,
    setTarget,
    candidates,
    currentSession,
    resolveSession,
  };
}

type AgentTargetPickerProps = {
  candidates: SessionInfo[];
  target: AgentTarget;
  onChange: (target: AgentTarget) => void;
  projectId?: string;
  onProjectChange?: (projectId: string) => void;
  side?: "top" | "bottom";
  align?: "start" | "end";
  label?: string;
  disabled?: boolean;
  className?: string;
};

/**
 * Picks which agent session receives a hand-off (PR comments, failing checks,
 * diff review notes), with optional project switching and a "New session" choice.
 */
export function AgentTargetPicker({
  candidates,
  target,
  onChange,
  projectId,
  onProjectChange,
  side = "bottom",
  align = "end",
  label = "Send to",
  disabled = false,
  className,
}: AgentTargetPickerProps) {
  const projects = useUI((s) => s.projects);
  const [projectsOpen, setProjectsOpen] = useState(false);

  const canSwitchProject = projectId !== undefined && Boolean(onProjectChange) && projects.length > 0;
  const currentSession = target === "new" ? null : candidates.find((s) => s.id === target) ?? null;
  const targetProject =
    projectId && !isUnbound(projectId) ? projects.find((p) => p.id === projectId) : undefined;
  const targetProjectName = targetProject?.name ?? (isUnbound(projectId ?? "") ? "Home" : "Project");

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          disabled={disabled}
          aria-label="Choose session to receive hand-off"
          title="Session that receives this hand-off"
          className={cn(
            "inline-flex h-6 min-w-0 max-w-[13rem] cursor-pointer items-center gap-1 rounded-md px-1.5 text-[11px] font-normal normal-case tracking-normal text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50",
            className
          )}
        >
          {targetProject?.color ? (
            <span
              className="size-1.5 shrink-0 rounded-full"
              style={{ backgroundColor: projectAccent(targetProject.color) }}
              aria-hidden
            />
          ) : null}
          <span className="shrink-0">Session:</span>
          <span className="truncate text-foreground">
            {currentSession ? currentSession.name : "New session"}
          </span>
          <ChevronDown className="size-3 shrink-0" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent side={side} align={align} className="max-h-80 w-60 overflow-auto">
        {canSwitchProject ? (
          <>
            <DropdownMenuSub open={projectsOpen} onOpenChange={setProjectsOpen}>
              <DropdownMenuSubTrigger>
                <span className="shrink-0 text-muted-foreground">Project:</span>
                <span className="min-w-0 flex-1 truncate">{targetProjectName}</span>
              </DropdownMenuSubTrigger>
              <DropdownMenuSubContent className="max-h-72 w-56 overflow-auto">
                <DropdownMenuItem
                  onSelect={(e) => {
                    e.preventDefault();
                    onProjectChange?.("");
                    setProjectsOpen(false);
                  }}
                >
                  <span className="min-w-0 flex-1 truncate">Home</span>
                  {isUnbound(projectId ?? "") ? <Check className="size-3.5 shrink-0" /> : null}
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                {projects.map((project) => (
                  <DropdownMenuItem
                    key={project.id}
                    onSelect={(e) => {
                      e.preventDefault();
                      onProjectChange?.(project.id);
                      setProjectsOpen(false);
                    }}
                  >
                    <span
                      className="size-2 shrink-0 rounded-full"
                      style={{ backgroundColor: projectAccent(project.color) }}
                    />
                    <span className="min-w-0 flex-1 truncate">{project.name}</span>
                    {project.id === projectId ? <Check className="size-3.5 shrink-0" /> : null}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuSubContent>
            </DropdownMenuSub>
            <DropdownMenuSeparator />
          </>
        ) : null}

        <DropdownMenuLabel className="text-[11px] font-medium text-muted-foreground">
          {label}
        </DropdownMenuLabel>
        {candidates.map((session) => (
          <DropdownMenuItem key={session.id} onSelect={() => onChange(session.id)}>
            <span className="min-w-0 flex-1 truncate">{session.name}</span>
            {session.id === target ? <Check className="size-3.5 shrink-0" /> : null}
          </DropdownMenuItem>
        ))}
        {candidates.length > 0 ? <DropdownMenuSeparator /> : null}
        <DropdownMenuItem onSelect={() => onChange("new")}>
          <Plus className="size-3.5 shrink-0 opacity-70" />
          <span className="min-w-0 flex-1 truncate">New session</span>
          {target === "new" ? <Check className="size-3.5 shrink-0" /> : null}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
