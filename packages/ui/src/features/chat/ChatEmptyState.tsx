import {
  Folder,
  GitBranch,
  NotebookPen,
  ShieldAlert,
  ShieldCheck,
  ShieldOff,
  Sparkles,
  type LucideIcon,
} from "lucide-react";
import { LiveBotFace, type BotFaceBot } from "@/features/bots";
import { isSessionWorktree } from "@/features/git";
import { AgentIcon, agentLabel } from "@/features/sidebar/AgentIcon";
import { projectAccent } from "@/lib/projectColors";
import { isUnbound } from "@/lib/sessions";
import { cn } from "@/lib/utils";
import { useBots, useGitStatus } from "@/queries";
import { useUI } from "@/store/ui";
import type { ChatModelOption, ChatState } from "./types";

type BotMeta = BotFaceBot & {
  id: string;
  sessionId?: string;
  purpose?: string;
};

type ModeMeta = { label: string; Icon: LucideIcon; tone: string };

const MODE_META: Record<string, ModeMeta> = {
  ask: { label: "Ask first", Icon: ShieldCheck, tone: "text-muted-foreground" },
  "accept-edits": {
    label: "Auto-edit",
    Icon: ShieldAlert,
    tone: "text-status-waiting",
  },
  auto: {
    label: "Auto",
    Icon: Sparkles,
    tone: "text-status-success",
  },
  "full-access": {
    label: "Full access",
    Icon: ShieldOff,
    tone: "text-status-error",
  },
  plan: { label: "Plan only", Icon: NotebookPen, tone: "text-primary" },
};

function effortLabel(level: string): string {
  if (level === "xhigh") return "Extra high";
  return level.charAt(0).toUpperCase() + level.slice(1);
}

function toDisplayPath(cwd: string): string {
  if (!cwd) return "";
  return cwd.replace(/^\/Users\/[^/]+/, "~");
}

/**
 * Centered start screen for an empty chat: the active agent's mark, project
 * and branch context, and live session defaults so the user sees what will
 * run before typing.
 */
export function ChatEmptyState({
  sessionId,
  adapterId,
  state,
  models = [],
}: {
  sessionId: string;
  adapterId: string;
  state: ChatState;
  models?: ChatModelOption[];
}) {
  const sessions = useUI((s) => s.sessions);
  const projects = useUI((s) => s.projects);
  const session = sessions.find((x) => x.id === sessionId);
  const { data: botsData } = useBots();
  const bots = Array.isArray(botsData) ? (botsData as BotMeta[]) : [];
  const bot = bots.find(
    (b) => (session?.botId && b.id === session.botId) || b.sessionId === sessionId
  );
  const project =
    session && !isUnbound(session.projectId)
      ? projects.find((p) => p.id === session.projectId)
      : undefined;
  const cwd = session?.cwd || "";
  const { data: gitData } = useGitStatus(cwd || undefined);
  const git = gitData as { isRepo?: boolean; branch?: string } | undefined;
  const branch = git?.isRepo ? git.branch || null : null;
  const worktree = !!project && !!session && isSessionWorktree(session.cwd, project.path);
  const projectColor = project?.color ? projectAccent(project.color) : null;

  const currentModel =
    models.find((m) => m.id === state.model) ?? (state.model ? null : models[0]);
  const modelName = currentModel?.label || state.model || "Default model";
  const effort = currentModel && !currentModel.efforts?.length ? undefined : state.effort;
  const mode = MODE_META[state.permissionMode || "ask"] || MODE_META.ask;
  const displayPath = toDisplayPath(cwd);
  const displayAgent = adapterId ? agentLabel(adapterId) : "";

  return (
    <div className="flex size-full min-w-0 items-center justify-center px-6 py-10">
      <div className="flex w-full min-w-0 max-w-lg flex-col items-center gap-4 text-center">
        {bot ? (
          <LiveBotFace bot={bot} size={48} />
        ) : (
          <div className="flex size-12 items-center justify-center rounded-2xl border border-border/60 bg-muted/30 shadow-xs">
            <AgentIcon agent={adapterId || undefined} className="size-7" />
          </div>
        )}

        <div className="flex w-full min-w-0 flex-col items-center gap-1.5">
          <h2 className="text-base font-medium text-foreground">
            {bot ? `What should ${bot.name} take on?` : "What should the agent work on?"}
          </h2>

          {bot ? (
            <p className="max-w-md text-sm leading-relaxed text-muted-foreground">
              {bot.purpose || "Passes the work on, then says here what came of it."}
            </p>
          ) : null}

          {!bot ? (
            <div className="flex w-full min-w-0 flex-col items-center gap-1">
              {project || branch ? (
                <div className="flex flex-wrap items-center justify-center gap-2 text-xs text-foreground/85">
                  {project ? (
                    <span className="inline-flex min-w-0 max-w-72 items-center gap-1.5">
                      {projectColor ? (
                        <span
                          className="size-2 shrink-0 rounded-full"
                          style={{ backgroundColor: projectColor }}
                          aria-hidden
                        />
                      ) : null}
                      <span className="min-w-0 truncate font-medium">{project.name}</span>
                      {worktree ? (
                        <span className="min-w-0 truncate text-muted-foreground">· {cwd.split("/").filter(Boolean).pop()}</span>
                      ) : null}
                    </span>
                  ) : null}
                  {branch ? (
                    <span
                      title={branch}
                      className="inline-flex min-w-0 max-w-56 items-center gap-1 rounded-md border border-border/50 bg-muted/30 px-1.5 py-0.5 font-mono text-meta text-muted-foreground"
                    >
                      <GitBranch className="size-3 shrink-0" />
                      <span className="truncate">{branch}</span>
                    </span>
                  ) : null}
                </div>
              ) : null}

              {displayPath ? (
                <div
                  className="inline-flex max-w-full items-center gap-1.5 font-mono text-xs text-muted-foreground"
                  title={cwd}
                >
                  <Folder className="size-3.5 shrink-0 opacity-70" />
                  <span className="truncate">{displayPath}</span>
                </div>
              ) : null}
            </div>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center justify-center gap-1.5 text-xs text-muted-foreground">
          {displayAgent ? (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-border/50 bg-muted/25 px-2.5 py-0.5 text-foreground/80">
              <AgentIcon agent={adapterId} className="size-3 shrink-0" />
              {displayAgent}
            </span>
          ) : null}
          <span className="inline-flex items-center gap-1 rounded-full border border-border/50 bg-muted/25 px-2.5 py-0.5">
            <span className="text-foreground/80">{modelName}</span>
            {effort ? <span className="text-muted-foreground">· {effortLabel(effort)}</span> : null}
          </span>
          <span
            className={cn(
              "inline-flex items-center gap-1 rounded-full border border-border/50 bg-muted/25 px-2.5 py-0.5",
              mode.tone
            )}
          >
            <mode.Icon className="size-3 shrink-0" />
            {mode.label}
          </span>
        </div>

        {!bot ? (
          <div className="text-xs text-muted-foreground/70">
            <span className="font-mono">@</span> files · <span className="font-mono">/</span>{" "}
            commands · <span className="font-mono">#</span> PRs · drop files or images
          </div>
        ) : null}
      </div>
    </div>
  );
}
