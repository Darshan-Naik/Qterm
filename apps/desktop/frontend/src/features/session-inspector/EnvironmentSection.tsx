import type { ReactNode } from "react";
import { ProjectDot } from "@/components/project";
import { effortLabel } from "@/features/chat/composer/effortLabel";
import { useChatRunsOn } from "@/features/chat/useChatSession";
import { AgentIcon } from "@/features/sidebar/AgentIcon";
import { homeRelative } from "@/lib/homePath";
import { providerLabel } from "@/lib/providers";
import { isUnbound } from "@/lib/sessions";
import type { ProjectInfo, SessionInfo } from "@/store/ui";
import { InspectorSection } from "./InspectorSection";
import type { SessionGit } from "./types";

type Props = {
  session: SessionInfo;
  project: ProjectInfo | null;
  git: SessionGit | undefined;
  /** A bot belongs to no project, and its folder only holds its own notes. */
  isBot: boolean;
};

const MUTED = "shrink-0 text-meta text-muted-foreground";

/** What the session runs on, and where. */
export function EnvironmentSection({ session, project, git, isBot }: Props) {
  const inChat = session.view === "chat";
  const runsOn = useChatRunsOn(session.id, inChat);
  const agent = runsOn.agent || session.adapterId || session.agentCli || "";
  const agentName = agent && agent !== "plain" ? providerLabel(agent) : "None";
  const place = project?.name || (isUnbound(session.projectId) ? "Home" : "Project");

  return (
    <InspectorSection id="environment" summary={agentName === "None" ? place : agentName}>
      <dl className="space-y-1.5">
        <Row label="Agent">
          {agentName === "None" ? null : <AgentIcon agent={agent} className="size-3.5" />}
          <span className="truncate">{agentName}</span>
          <span className={MUTED}>{inChat ? "chat" : "terminal"}</span>
        </Row>
        {inChat ? (
          <Row label="Model">
            <span className="truncate">{runsOn.model || "Default"}</span>
            {runsOn.effort ? <span className={MUTED}>{effortLabel(runsOn.effort)} effort</span> : null}
          </Row>
        ) : null}
        {isBot ? null : (
          <>
            <Row label="Project">
              {project ? <ProjectDot color={project.color} /> : null}
              <span className="truncate">{place}</span>
            </Row>
            <Row label="Folder" title={session.cwd}>
              <span className="truncate">{homeRelative(session.cwd || "") || "None"}</span>
            </Row>
          </>
        )}
        {git?.isRepo && !isBot ? (
          <Row label="Branch" title={git.branch}>
            <span className="truncate">{git.branch || "Detached"}</span>
            {session.worktree ? <span className={MUTED}>worktree</span> : null}
            {git.ahead || git.behind ? (
              <span className={`${MUTED} tabular-nums`}>
                {[git.ahead ? `↑${git.ahead}` : "", git.behind ? `↓${git.behind}` : ""].filter(Boolean).join(" ")}
              </span>
            ) : null}
          </Row>
        ) : null}
      </dl>
    </InspectorSection>
  );
}

function Row({ label, title, children }: { label: string; title?: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[60px_1fr] gap-2 text-xs">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="flex min-w-0 items-center gap-1.5 text-sidebar-foreground" title={title}>
        {children}
      </dd>
    </div>
  );
}
