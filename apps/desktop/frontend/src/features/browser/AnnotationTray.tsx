import { useEffect, useMemo, useState } from "react";
import { Call } from "@wailsio/runtime";
import { Check, ChevronDown, ChevronUp, Loader2, Plus, Send, X } from "lucide-react";
import { toast } from "sonner";
import { ChatSend, SendPromptToSession } from "../../../wailsjs/go/main/App";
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
import { useUI, type SessionInfo } from "@/store/ui";
import { errorText } from "./address";
import {
  annotationLocation,
  annotationTarget,
  buildAnnotationsBrief,
  isSketchNote,
} from "./annotationBrief";
import { captureTabSnapshot } from "./snapshot";
import type { BrowserNote } from "./types";

type TargetChoice = "new" | string;

type AnnotationTrayProps = {
  /** The tab on screen, which menus are drawn over. The notes may be from any. */
  tabId: string | null;
  projectId: string;
  notes: BrowserNote[];
  onRemove: (noteId: string) => void;
  onClear: () => void;
  onSent?: (sentIds: string[]) => void;
};

function isEligibleAgentSession(s: SessionInfo, projectId: string): boolean {
  if (s.createdBy === "terminal-panel") return false;
  if (s.botId) return false;
  if (s.kind !== "agent") return false;
  const sessionUnbound = isUnbound(s.projectId);
  const targetUnbound = isUnbound(projectId);
  if (targetUnbound) return sessionUnbound;
  return s.projectId === projectId;
}

/**
 * Collapsible queue of browser comments and marked-up screenshots ready to
 * send straight to an agent session (existing or new).
 */
export function AnnotationTray({
  tabId,
  projectId,
  notes,
  onRemove,
  onClear,
  onSent,
}: AnnotationTrayProps) {
  const sessions = useUI((s) => s.sessions);
  const projects = useUI((s) => s.projects);
  const focusedSessionId = useUI(workingSessionId);

  const [expanded, setExpanded] = useState(false);
  const [targetProjectId, setTargetProjectId] = useState(projectId);
  const [target, setTarget] = useState<TargetChoice>("new");
  const [targetTouched, setTargetTouched] = useState(false);
  const [projectsOpen, setProjectsOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const [thumbs, setThumbs] = useState<Record<string, string>>({});

  // Sync default target project when switching browser panels unless user picked another.
  useEffect(() => {
    setTargetProjectId(projectId);
    setTargetTouched(false);
  }, [projectId]);

  const candidates = useMemo(
    () => sessions.filter((s) => isEligibleAgentSession(s, targetProjectId)),
    [sessions, targetProjectId]
  );

  // Pick a sensible default session (focused in this project, else latest, else new).
  useEffect(() => {
    if (targetTouched) {
      if (target !== "new" && !candidates.some((s) => s.id === target)) {
        setTarget(candidates[candidates.length - 1]?.id ?? "new");
      }
      return;
    }
    const focused = candidates.find((s) => s.id === focusedSessionId);
    if (focused) {
      setTarget(focused.id);
    } else if (candidates.length > 0) {
      setTarget(candidates[candidates.length - 1].id);
    } else {
      setTarget("new");
    }
  }, [candidates, focusedSessionId, target, targetTouched]);

  // Load mini previews for notes that have screenshots when the tray is expanded.
  const shotKey = useMemo(
    () => notes.map((n) => `${n.id}:${n.screenshotPath || ""}`).join("|"),
    [notes]
  );
  useEffect(() => {
    if (!expanded || notes.length === 0) return;
    const ids = notes.filter((n) => n.screenshotPath).map((n) => n.id);
    if (ids.length === 0) {
      setThumbs({});
      return;
    }
    let cancelled = false;
    void Call.ByName("main.App.BrowserReadNoteImages", projectId, ids)
      .then((res) => {
        if (cancelled) return;
        const map = (res as Record<string, string> | null) ?? {};
        setThumbs(map);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [expanded, projectId, shotKey, notes.length]);

  if (notes.length === 0) return null;

  const currentSession = target === "new" ? null : candidates.find((s) => s.id === target) ?? null;
  const targetProjectName = isUnbound(targetProjectId)
    ? "Home"
    : projects.find((p) => p.id === targetProjectId)?.name ?? "Project";

  const handleSend = async () => {
    if (sending || notes.length === 0) return;
    setSending(true);
    const batch = notes.slice();
    try {
      const ids = batch.map((n) => n.id);
      let imageMap: Record<string, string> = {};
      try {
        imageMap =
          ((await Call.ByName("main.App.BrowserReadNoteImages", projectId, ids)) as Record<string, string> | null) ??
          {};
      } catch {
        imageMap = {};
      }

      const images = batch
        .map((n) => imageMap[n.id])
        .filter((b64): b64 is string => typeof b64 === "string" && b64.length > 0)
        .map((data) => ({ mediaType: "image/png", data }));

      const brief = buildAnnotationsBrief(batch);

      let destination = currentSession;
      if (!destination) {
        destination = await createAgentChat(isUnbound(targetProjectId) ? "" : targetProjectId, {
          view: "chat",
        });
      } else {
        await focusSession(destination.id, { mode: "pinned" });
      }

      if (destination.view === "cli") {
        await SendPromptToSession(destination.id, brief);
      } else {
        const res = await ChatSend(destination.id, brief, images);
        if (res?.droppedImages) {
          toast.error("The agent can't read images, so screenshot attachments were left out");
        }
      }

      onSent?.(ids);
      setExpanded(false);
      toast.success(
        `Sent ${batch.length} annotation${batch.length === 1 ? "" : "s"} to ${destination.name}`
      );
    } catch (e) {
      toast.error(errorText(e, "Couldn't send annotations to the agent"));
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="shrink-0 border-t border-border/60 bg-sidebar/80 text-xs">
      {expanded ? (
        <ul className="max-h-52 overflow-y-auto border-b border-border/40 py-1">
          {notes.map((note, index) => {
            const thumb = thumbs[note.id];
            const sketch = isSketchNote(note);
            const body = note.comment.trim() || annotationTarget(note);
            const meta = `${annotationTarget(note)} · ${annotationLocation(note)}`;
            return (
              <li
                key={note.id}
                className="group/item flex items-start gap-2 px-2.5 py-1.5 transition-colors hover:bg-accent/40"
              >
                <span className="mt-0.5 flex h-4 min-w-4 shrink-0 items-center justify-center rounded-full bg-primary px-1 text-[9.5px] font-semibold text-primary-foreground">
                  {index + 1}
                </span>
                {thumb ? (
                  <img
                    src={`data:image/png;base64,${thumb}`}
                    alt={sketch ? "Marked screenshot" : "Element preview"}
                    className="mt-0.5 h-8 w-11 shrink-0 rounded border border-border/60 bg-background object-cover"
                  />
                ) : null}
                <div className="min-w-0 flex-1">
                  <div className="line-clamp-2 whitespace-pre-wrap break-words text-[12px] leading-4">
                    {body}
                  </div>
                  <div
                    className="mt-0.5 truncate text-[10px] text-muted-foreground/80"
                    title={note.element.source || note.element.selector || note.pageUrl}
                  >
                    {meta}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onRemove(note.id)}
                  aria-label="Remove comment"
                  title="Remove comment"
                  className="flex size-5 shrink-0 items-center justify-center rounded text-muted-foreground opacity-0 transition-opacity hover:bg-accent hover:text-accent-foreground focus-visible:opacity-100 group-hover/item:opacity-100"
                >
                  <X className="size-3" />
                </button>
              </li>
            );
          })}
        </ul>
      ) : null}

      <div className="flex h-9 items-center gap-1 px-2">
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          aria-expanded={expanded}
          title={expanded ? "Hide annotations" : "Show annotations"}
          className="inline-flex min-w-0 items-center gap-1.5 rounded-md px-1.5 py-1 text-left transition-colors hover:bg-accent"
        >
          <span className="flex h-4 min-w-4 items-center justify-center rounded-full bg-primary/15 px-1 text-[10px] font-semibold text-primary">
            {notes.length}
          </span>
          <span className="truncate text-[11.5px]">
            comment{notes.length === 1 ? "" : "s"} for the agent
          </span>
          <ChevronUp
            className={cn(
              "size-3 shrink-0 text-muted-foreground transition-transform",
              expanded && "rotate-180"
            )}
          />
        </button>

        <span className="flex-1" />

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              aria-label="Choose session to receive annotations"
              title="Session that receives these annotations"
              onPointerDown={() => {
                if (tabId) void captureTabSnapshot(tabId, { force: true });
              }}
              className="inline-flex h-6 min-w-0 max-w-[11rem] items-center gap-1 rounded-md px-1.5 text-[11px] text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
            >
              <span className="shrink-0">Session:</span>
              <span className="truncate text-foreground">
                {currentSession ? currentSession.name : "New session"}
              </span>
              <ChevronDown className="size-3 shrink-0" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent side="top" align="end" className="max-h-80 w-60 overflow-auto">
            {projects.length > 0 ? (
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
                        setTargetProjectId("");
                        setTargetTouched(false);
                        setProjectsOpen(false);
                      }}
                    >
                      <span className="min-w-0 flex-1 truncate">Home</span>
                      {isUnbound(targetProjectId) ? <Check className="size-3.5 shrink-0" /> : null}
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    {projects.map((p) => (
                      <DropdownMenuItem
                        key={p.id}
                        onSelect={(e) => {
                          e.preventDefault();
                          setTargetProjectId(p.id);
                          setTargetTouched(false);
                          setProjectsOpen(false);
                        }}
                      >
                        <span
                          className="size-2 shrink-0 rounded-full"
                          style={{ backgroundColor: projectAccent(p.color) }}
                        />
                        <span className="min-w-0 flex-1 truncate">{p.name}</span>
                        {p.id === targetProjectId ? <Check className="size-3.5 shrink-0" /> : null}
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuSubContent>
                </DropdownMenuSub>
                <DropdownMenuSeparator />
              </>
            ) : null}

            <DropdownMenuLabel className="text-[11px] font-medium text-muted-foreground">
              Send annotations to
            </DropdownMenuLabel>
            {candidates.map((session) => (
              <DropdownMenuItem
                key={session.id}
                onSelect={() => {
                  setTarget(session.id);
                  setTargetTouched(true);
                }}
              >
                <span className="min-w-0 flex-1 truncate">{session.name}</span>
                {session.id === target ? <Check className="size-3.5 shrink-0" /> : null}
              </DropdownMenuItem>
            ))}
            {candidates.length > 0 ? <DropdownMenuSeparator /> : null}
            <DropdownMenuItem
              onSelect={() => {
                setTarget("new");
                setTargetTouched(true);
              }}
            >
              <Plus className="size-3.5 shrink-0 opacity-70" />
              <span className="min-w-0 flex-1 truncate">New session</span>
              {target === "new" ? <Check className="size-3.5 shrink-0" /> : null}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>

        <button
          type="button"
          onClick={onClear}
          disabled={sending}
          className="h-6 rounded-md px-1.5 text-[11px] text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground disabled:opacity-50"
        >
          Clear
        </button>

        <button
          type="button"
          onClick={() => void handleSend()}
          disabled={sending}
          className="inline-flex h-6 items-center gap-1 rounded-md bg-primary px-2 text-[11px] font-medium text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-50"
        >
          {sending ? <Loader2 className="size-3 animate-spin" /> : <Send className="size-3" />}
          Send
        </button>
      </div>
    </div>
  );
}
