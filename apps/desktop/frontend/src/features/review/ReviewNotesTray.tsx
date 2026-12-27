import { useState } from "react";
import { ChevronDown, ChevronUp, Loader2, MessageSquarePlus, MessageSquareText, Send, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { AgentTargetPicker, useAgentTarget } from "@/components/agent/AgentTargetPicker";
import { Button } from "@/components/ui/button";
import { addNotesToChat, focusComposer } from "@/features/chat/composer/addNotesToChat";
import { IN_PANEL_WINDOW } from "@/lib/panelWindow";
import { focusSession } from "@/lib/sessions";
import { cn } from "@/lib/utils";
import { SendPromptToSession } from "../../../wailsjs/go/main/App";
import { noteLocation, withReviewNotes } from "./noteText";
import {
  clearReviewNotes,
  removeReviewNote,
  useReviewNotes,
} from "./reviewNotes";

export function ReviewNotesTray({
  scopeKey,
  projectId,
  className,
}: {
  scopeKey: string;
  projectId?: string;
  className?: string;
}) {
  const notes = useReviewNotes(scopeKey);
  const [expanded, setExpanded] = useState(false);
  const [sending, setSending] = useState(false);
  const agentTarget = useAgentTarget(projectId ?? "");

  if (notes.length === 0) return null;

  const handleSend = async () => {
    const snapshot = notes.slice();
    if (snapshot.length === 0 || sending) return;

    const prompt = withReviewNotes("", snapshot);
    setSending(true);
    try {
      const destination = await agentTarget.resolveSession();
      await SendPromptToSession(destination.id, prompt);
      clearReviewNotes(
        scopeKey,
        snapshot.map((n) => n.id),
      );
      setExpanded(false);
      toast.success(
        `Sent ${snapshot.length} review ${snapshot.length === 1 ? "note" : "notes"} to ${destination.name}`,
      );
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : String(err || "Could not send review notes"),
      );
    } finally {
      setSending(false);
    }
  };

  // Only a chat has a box to put them in, and only the main window has chats.
  const chat = agentTarget.currentSession?.view === "chat" && !IN_PANEL_WINDOW ? agentTarget.currentSession : null;
  const addToChat = (sessionId: string) => {
    addNotesToChat(sessionId, notes);
    clearReviewNotes(scopeKey, notes.map((n) => n.id));
    setExpanded(false);
    void focusSession(sessionId).then(() => focusComposer(sessionId));
  };

  return (
    <div
      className={cn(
        "shrink-0 border-t border-border/70 bg-sidebar/70 text-[12px]",
        className,
      )}
    >
      {expanded ? (
        <div className="max-h-52 overflow-y-auto border-b border-border/60 px-3 py-2">
          <ul className="space-y-1.5">
            {notes.map((note) => (
              <li
                key={note.id}
                className="group flex items-start gap-2 rounded-md border border-border/50 bg-background/70 px-2.5 py-1.5"
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate font-mono text-[10.5px] text-muted-foreground">
                    {noteLocation(note)}
                    {note.side === "original" ? " (before changes)" : ""}
                  </p>
                  <p className="whitespace-pre-wrap break-words text-[12px] text-foreground">
                    {note.text}
                  </p>
                </div>
                <button
                  type="button"
                  aria-label="Delete note"
                  title="Delete note"
                  onClick={() => removeReviewNote(scopeKey, note.id)}
                  className="mt-0.5 flex size-5 shrink-0 cursor-pointer items-center justify-center rounded text-muted-foreground opacity-70 transition-colors hover:bg-accent hover:text-destructive hover:opacity-100"
                >
                  <X className="size-3" />
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <div className="flex items-center gap-2 px-3 py-1.5">
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          aria-expanded={expanded}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded px-1.5 py-0.5 text-[11.5px] font-medium text-foreground transition-colors hover:bg-accent/60"
        >
          <MessageSquareText className="size-3.5 text-primary" />
          <span>
            {notes.length} review {notes.length === 1 ? "note" : "notes"}
          </span>
          {expanded ? (
            <ChevronDown className="size-3.5 text-muted-foreground" />
          ) : (
            <ChevronUp className="size-3.5 text-muted-foreground" />
          )}
        </button>

        <span className="flex-1" />

        <AgentTargetPicker
          candidates={agentTarget.candidates}
          target={agentTarget.target}
          onChange={agentTarget.setTarget}
          projectId={agentTarget.targetProjectId}
          onProjectChange={agentTarget.setTargetProjectId}
          side="top"
          label="Send review notes to"
          disabled={sending}
        />

        <Button
          type="button"
          size="sm"
          variant="ghost"
          disabled={sending}
          className="h-6 gap-1 px-2 text-[11px] text-muted-foreground hover:text-destructive"
          onClick={() => {
            clearReviewNotes(scopeKey);
            setExpanded(false);
          }}
        >
          <Trash2 className="size-3" />
          Clear
        </Button>

        {chat ? (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            disabled={sending}
            title="Add to the message box"
            className="h-6 gap-1 px-2 text-[11px]"
            onClick={() => addToChat(chat.id)}
          >
            <MessageSquarePlus className="size-3" />
            Add to chat
          </Button>
        ) : null}

        <Button
          type="button"
          size="sm"
          disabled={sending}
          className="h-6 gap-1.5 px-2.5 text-[11px]"
          onClick={() => void handleSend()}
        >
          {sending ? <Loader2 className="size-3 animate-spin" /> : <Send className="size-3" />}
          Send to agent
        </Button>
      </div>
    </div>
  );
}
