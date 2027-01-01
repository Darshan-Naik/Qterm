import { memo, type ComponentType } from "react";
import { HandleDeepLink } from "../../../wailsjs/go/main/App";
import { openWebLink } from "@/features/browser/openLink";
import { HighlightedCode } from "@/features/chat/HighlightedCode";
import { FileIcon } from "@/features/files/FileIcon";
import { FolderIcon } from "@/features/files/FolderIcon";
import { languageOf } from "@/features/files/fileKinds";
import { openPullRequest } from "@/features/pull-request/openPullRequest";
import { PRStateIcon } from "@/features/pull-request/PRStateIcon";
import { noteLocation } from "@/features/review/noteText";
import { AgentIcon } from "@/features/sidebar/AgentIcon";
import { projectAccent } from "@/lib/projectColors";
import { providerLabel } from "@/lib/providers";
import { focusSession } from "@/lib/sessions";
import { goToProject } from "@/lib/goToProject";
import { useUI } from "@/store/ui";
import { PromptChip } from "./PromptChip";
import { knownPullRequest } from "./promptSources";
import { parseAgentReferenceId } from "./references";
import type { PromptToken, PromptTokenKind } from "./tokens";
import { usePromptTags } from "./usePromptTags";

export type TokenChipProps = {
  token: PromptToken;
  /** Opens a file it names, by path and line. Without it a file isn't opened. */
  onOpenFile?: (path: string) => void;
};

const ICON_CLASS = "size-3";

function openTaggedSession(id: string, where: "live" | "archived" | "elsewhere") {
  if (where === "live") void focusSession(id);
  else if (where === "archived") void import("@/lib/sessionArchive").then((m) => m.unarchiveSession(id));
  // A window with no workspace of its own: the app shows it.
  else void HandleDeepLink(`qterm://session/${id}`);
}

/**
 * The session a tag names, as it is now: renamed or moved since, the chip says
 * so. One that is gone keeps the name it was tagged under.
 */
function SessionChip({ token }: TokenChipProps) {
  const id = token.id ?? "";
  const session = useUI((s) => s.sessions.find((x) => x.id === id) ?? s.archivedSessions.find((x) => x.id === id));
  const live = useUI((s) => s.sessions.some((x) => x.id === id));
  const project = useUI((s) => (session ? s.projects.find((p) => p.id === session.projectId) : undefined));
  const listed = usePromptTags(!session).sessions.find((s) => !session && s.id === id);
  const name = session?.name ?? listed?.name;
  const place = project?.name ?? listed?.where;
  const color = project?.color ?? listed?.color;
  return (
    <PromptChip
      kind="session"
      label={name ?? token.label}
      title={name ? [name, place].filter(Boolean).join(" · ") : `${token.label} is no longer in the app`}
      color={color ? projectAccent(color) : undefined}
      target={{ session: id }}
      onOpen={name ? () => openTaggedSession(id, live ? "live" : session ? "archived" : "elsewhere") : undefined}
    />
  );
}

function ProjectChip({ token }: TokenChipProps) {
  const own = useUI((s) => s.projects.find((p) => p.id === token.id));
  const listed = usePromptTags(!own).projects.find((p) => p.id === token.id);
  const project = own ?? listed;
  return (
    <PromptChip
      kind="project"
      label={project?.name ?? token.label}
      title={project?.path ?? `${token.label} is no longer in the app`}
      color={project ? projectAccent(project.color) : undefined}
      onOpen={own ? () => void goToProject(own.id) : undefined}
    />
  );
}

/** An agent to give work to, on the model that was picked with it. */
function AgentChip({ token }: TokenChipProps) {
  const { adapterId, model } = parseAgentReferenceId(token.id ?? "");
  const agent = usePromptTags(true).agents.find((a) => a.adapterId === adapterId);
  const name = agent?.name ?? providerLabel(adapterId);
  const modelName = model && (agent?.models.find((m) => m.id === model)?.label ?? model);
  return (
    <PromptChip
      kind="agent"
      label={modelName ? `${name} · ${modelName}` : name}
      icon={<AgentIcon agent={adapterId} className={ICON_CLASS} />}
    />
  );
}

function PullRequestChip({ token }: TokenChipProps) {
  const url = token.id ?? token.raw;
  const pr = knownPullRequest(url);
  const here = useUI((s) => !!pr && s.projects.some((p) => p.id === pr.projectId));
  return (
    <PromptChip
      kind="pr"
      label={pr ? `${token.label} ${pr.title}` : token.label}
      title={pr ? `${token.label} ${pr.title}` : url}
      icon={pr ? <PRStateIcon state={pr.state} className={ICON_CLASS} /> : undefined}
      target={{ href: url }}
      onOpen={() => (pr && here ? openPullRequest(pr.projectId, Number(token.label.slice(1))) : openWebLink(url))}
    />
  );
}

function FileChip({ token, onOpenFile }: TokenChipProps) {
  const path = token.path ?? "";
  const folder = path.endsWith("/");
  const file = path.replace(/(?::\d+)+$|#L.*$/i, "");
  return (
    <PromptChip
      kind="file"
      label={token.label}
      title={path}
      icon={
        folder ? (
          <FolderIcon path={path.replace(/\/+$/, "")} open={false} className={ICON_CLASS} />
        ) : (
          <FileIcon path={file} className={ICON_CLASS} />
        )
      }
      onOpen={onOpenFile && !folder ? () => onOpenFile(path) : undefined}
    />
  );
}

function CommentChip({ token, onOpenFile }: TokenChipProps) {
  const { note } = token;
  if (!note) return null;
  return (
    <PromptChip
      kind="comment"
      label={token.label}
      title={note.text}
      details={
        <>
          <p className="mt-2 max-h-40 select-text overflow-auto whitespace-pre-wrap break-words text-xs leading-relaxed text-foreground">
            {note.text}
          </p>
          {note.codeSnippet?.trim() ? (
            <pre className="mt-2 max-h-32 overflow-auto rounded border border-border/60 bg-muted/30 px-2 py-1 font-mono text-meta leading-relaxed text-foreground/85">
              <HighlightedCode code={note.codeSnippet} lang={languageOf(note.path)} />
            </pre>
          ) : null}
          <button
            type="button"
            disabled={!onOpenFile}
            onClick={() => onOpenFile?.(`${note.path}:${note.line}`)}
            title={onOpenFile ? "Open the file" : undefined}
            className="mt-2 block max-w-full truncate font-mono text-meta text-muted-foreground underline-offset-2 transition-colors enabled:hover:text-primary enabled:hover:underline"
          >
            {noteLocation(note)}
            {note.side === "original" ? " (before changes)" : ""}
          </button>
        </>
      }
    />
  );
}

function InvocationChip({ token }: TokenChipProps) {
  const written = token.raw.replace(/^[/@$]/, "") !== token.label ? token.raw : undefined;
  return <PromptChip kind={token.kind} label={token.label} description={token.description} meta={written} />;
}

const CHIPS: Record<PromptTokenKind, ComponentType<TokenChipProps>> = {
  skill: InvocationChip,
  command: InvocationChip,
  mcp: InvocationChip,
  session: SessionChip,
  project: ProjectChip,
  agent: AgentChip,
  pr: PullRequestChip,
  file: FileChip,
  comment: CommentChip,
};

/**
 * Something tagged in a message: the same chip in the box it is written in and
 * in the message once sent. Memoised, as the box draws again with every letter.
 */
export const TokenChip = memo(function TokenChip(props: TokenChipProps) {
  const Chip = CHIPS[props.token.kind];
  return <Chip {...props} />;
});
