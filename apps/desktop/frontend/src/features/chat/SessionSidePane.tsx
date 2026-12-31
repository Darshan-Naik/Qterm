import type { ReactNode } from "react";
import { Maximize2, X } from "lucide-react";
import { IconButton } from "@/components/ui/icon-button";
import { projectAccent } from "@/lib/projectColors";
import { focusSession, isUnbound } from "@/lib/sessions";
import { useUI } from "@/store/ui";
import { ChatBeside } from "./ChatBeside";
import { ChatPanel } from "./ChatPanel";

/**
 * Another session shown beside the conversation it works for (a bot's worker, a
 * delegated task).
 */
export function SessionSidePane({
  sessionId,
  title,
  icon,
  status,
  projectId,
  gone,
  onClose,
}: {
  sessionId: string;
  title: string;
  /** Goes before the title: who is on it. */
  icon?: ReactNode;
  status: { label: string; color?: string } | null;
  projectId?: string;
  /** Said when the session is no longer there. */
  gone: string;
  onClose: () => void;
}) {
  const known = useUI((s) => s.sessions.some((x) => x.id === sessionId));
  const project = useUI((s) => (projectId && !isUnbound(projectId) ? s.projects.find((p) => p.id === projectId) : undefined));

  return (
    <ChatBeside width="session" label={title}>
      <div className="flex shrink-0 items-start gap-1 border-b border-border/60 py-1.5 pl-4 pr-2">
        <div className="min-w-0 flex-1 py-0.5">
          <div className="flex items-center gap-1.5">
            {icon}
            <span className="truncate text-sm font-medium" title={title}>
              {title}
            </span>
          </div>
          {status ? (
            <div className="mt-0.5 flex min-w-0 items-center gap-1.5 text-meta text-muted-foreground">
              <span className="shrink-0 font-medium" style={status.color ? { color: status.color } : undefined}>
                {status.label}
              </span>
              {project ? (
                <>
                  <span aria-hidden>·</span>
                  <span
                    aria-hidden
                    className="size-2 shrink-0 rounded-[3px]"
                    style={{ backgroundColor: projectAccent(project.color) }}
                  />
                  <span className="truncate">{project.name}</span>
                </>
              ) : null}
            </div>
          ) : null}
        </div>
        <IconButton
          label="Open in tab"
          onClick={() => {
            onClose();
            void focusSession(sessionId);
          }}
        >
          <Maximize2 />
        </IconButton>
        <IconButton label="Close" onClick={onClose}>
          <X />
        </IconButton>
      </div>
      <div className="min-h-0 flex-1">
        {known ? (
          <ChatPanel key={sessionId} sessionId={sessionId} paneId={`beside:${sessionId}`} />
        ) : (
          <div className="flex size-full items-center justify-center text-xs text-muted-foreground">{gone}</div>
        )}
      </div>
    </ChatBeside>
  );
}
