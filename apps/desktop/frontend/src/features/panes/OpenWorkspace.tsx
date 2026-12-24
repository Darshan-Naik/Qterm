import { useEffect, useMemo, useState, type DragEvent } from "react";
import { FolderPlus, MessageSquarePlus, Search, Sparkles, Terminal } from "lucide-react";
import { toast } from "sonner";
import { AddProject, PickFolder } from "../../../wailsjs/go/main/App";
import { cn } from "@/lib/utils";
import {
  dropSessionOnOpenWorkspace,
  getActiveSessionDragId,
  isSessionDrag,
  isSessionDragActive,
  markSessionDropHandled,
  readDraggedSessionId,
  subscribeSessionDrag,
  trackSessionDragPoint,
} from "@/lib/sessionDrag";
import {
  createAgentChat,
  createDefaultAgentChat,
  createDefaultTerminal,
  createTerminal,
  focusSession,
  isUnbound,
  setActiveScope,
} from "@/lib/sessions";
import { isPanelTerminal } from "@/lib/terminalPanel";
import { shortcutLabelFor } from "@/lib/shortcuts";
import { ProjectDot } from "@/components/project";
import { AgentIcon } from "@/features/sidebar/AgentIcon";
import { uiStore, useUI, type ProjectInfo } from "@/store/ui";

/** Centered empty canvas with action cards and recent sessions; supports drag-drop to open. */
export function OpenWorkspace() {
  const [over, setOver] = useState(false);
  const keybindings = useUI((s) => s.keybindings);
  const sessions = useUI((s) => s.sessions);
  const projects = useUI((s) => s.projects);
  const sessionAgents = useUI((s) => s.sessionAgents);
  const activeScope = useUI((s) => s.activeScope);
  const project = useMemo(
    () => (!isUnbound(activeScope) ? projects.find((p) => p.id === activeScope) ?? null : null),
    [activeScope, projects]
  );

  const recentSessions = useMemo(() => {
    const list = sessions.filter((s) => !isPanelTerminal(s) && !s.background).slice(-5).reverse();
    return list.map((s) => ({
      session: s,
      project: isUnbound(s.projectId) ? undefined : projects.find((p) => p.id === s.projectId),
      agent: sessionAgents[s.id] || s.adapterId || s.agentCli || "",
    }));
  }, [sessions, projects, sessionAgents]);

  useEffect(
    () =>
      subscribeSessionDrag(() => {
        if (!isSessionDragActive()) setOver(false);
      }),
    []
  );

  const onDragOver = (e: DragEvent) => {
    if (!isSessionDrag(e) && !getActiveSessionDragId()) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    trackSessionDragPoint(e.clientX, e.clientY);
    setOver(true);
  };

  const onDrop = (e: DragEvent) => {
    if (!isSessionDrag(e) && !getActiveSessionDragId()) return;
    e.preventDefault();
    e.stopPropagation();
    setOver(false);
    const id = readDraggedSessionId(e);
    if (id) {
      markSessionDropHandled();
      void dropSessionOnOpenWorkspace(id);
    }
  };

  const startSession = () => {
    if (project) void createAgentChat(project.id);
    else void createDefaultAgentChat();
  };

  const startTerminal = () => {
    if (project) void createTerminal(project.id);
    else void createDefaultTerminal();
  };

  const addProject = async () => {
    try {
      const dir = await PickFolder();
      if (!dir) return;
      const added = (await AddProject(dir, "")) as ProjectInfo | null;
      if (!added) return;
      const prev = uiStore.get().projects;
      if (!prev.some((p) => p.id === added.id)) {
        uiStore.set({ projects: [...prev, added] });
      }
      await setActiveScope(added.id);
    } catch (e) {
      toast.error(String((e as { message?: string })?.message || e || "Could not add project"));
    }
  };

  return (
    <div
      className={cn(
        "relative flex h-full min-h-0 w-full flex-1 flex-col overflow-y-auto transition-colors",
        over ? "bg-primary/10" : "bg-panel"
      )}
      onDragOver={onDragOver}
      onDragLeave={() => setOver(false)}
      onDrop={onDrop}
      data-drop-open-workspace=""
    >
      {over ? (
        <div className="flex flex-1 items-center justify-center text-[13px] font-medium text-foreground">
          Drop session to open
        </div>
      ) : (
        <div className="flex flex-1 flex-col items-center justify-center px-6 py-10">
          <div className="w-full max-w-md space-y-6">
            <div className="flex flex-col items-center text-center">
              <div className="mb-3 flex size-12 items-center justify-center rounded-full border border-border/70 bg-card text-muted-foreground">
                <Sparkles className="size-5" />
              </div>
              <h1 className="flex max-w-full items-center gap-2 text-[15px] font-semibold tracking-tight text-foreground">
                {project ? <ProjectDot color={project.color} className="size-2" /> : null}
                <span className="truncate">{project ? project.name : "Ready to work"}</span>
              </h1>
              <p className="mt-1 text-[12.5px] text-muted-foreground">
                Start an agent session, open a terminal, or drag a session from the sidebar.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <ActionCard
                primary
                icon={<MessageSquarePlus className="size-4" />}
                label="New session"
                hint={shortcutLabelFor("newTerminal", keybindings)}
                description="Chat with an agent"
                onClick={startSession}
              />
              <ActionCard
                icon={<Terminal className="size-4" />}
                label="New terminal"
                description="Open a plain shell"
                onClick={startTerminal}
              />
              <ActionCard
                icon={<FolderPlus className="size-4" />}
                label="Add project"
                description="Track a repository"
                onClick={() => void addProject()}
              />
              <ActionCard
                icon={<Search className="size-4" />}
                label="Command palette"
                hint={shortcutLabelFor("commandPalette", keybindings)}
                description="Run any action"
                onClick={() => uiStore.set({ paletteOpen: true })}
              />
            </div>

            {recentSessions.length > 0 ? (
              <div className="space-y-1.5 pt-1">
                <div className="px-1 text-[10px] font-semibold uppercase tracking-[0.08em] text-muted-foreground/65">
                  Recent sessions
                </div>
                <div className="divide-y divide-border/40 overflow-hidden rounded-lg border border-border/60 bg-card/40">
                  {recentSessions.map(({ session, project, agent }) => (
                    <button
                      key={session.id}
                      type="button"
                      className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-[12.5px] transition-colors hover:bg-muted/50"
                      onClick={() => void focusSession(session.id)}
                    >
                      <AgentIcon agent={agent || undefined} className="size-3.5 shrink-0 opacity-75" />
                      <span className="min-w-0 flex-1 truncate text-foreground/90">{session.name}</span>
                      <span className="flex max-w-[45%] shrink-0 items-center gap-1.5 text-[11px] text-muted-foreground">
                        {project ? <ProjectDot color={project.color} /> : null}
                        <span className="truncate">{project?.name ?? "Home"}</span>
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
}

function ActionCard({
  icon,
  label,
  hint,
  description,
  primary = false,
  onClick,
}: {
  icon: React.ReactNode;
  label: string;
  hint?: string;
  description: string;
  primary?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "flex items-start gap-2.5 rounded-lg border px-3 py-2.5 text-left transition-colors",
        primary
          ? "border-primary/40 bg-primary/5 hover:border-primary/60 hover:bg-primary/10"
          : "border-border/70 bg-card/60 hover:border-border hover:bg-muted/50"
      )}
    >
      <span
        className={cn(
          "mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-md",
          primary ? "bg-primary/15 text-primary" : "bg-muted/80 text-muted-foreground"
        )}
      >
        {icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5">
          <span className="truncate text-[12.5px] font-medium text-foreground">{label}</span>
          {hint ? (
            <kbd className="ml-auto shrink-0 rounded border border-border/70 bg-background/70 px-1 py-px font-mono text-[9.5px] uppercase text-muted-foreground">
              {hint}
            </kbd>
          ) : null}
        </span>
        <span className="mt-0.5 block truncate text-[11px] text-muted-foreground">{description}</span>
      </span>
    </button>
  );
}
