import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { CornerDownRight } from "lucide-react";
import { ChatMarkdown } from "@/features/chat/ChatMarkdown";
import { formatTime } from "@/lib/formatTime";
import { cn } from "@/lib/utils";
import {
  messageKindColor,
  messageKindLabel,
  type OrchestratorMessageRecord,
} from "./graphGeometry";
import type { TeamCanvasMember } from "./TeamNode";

export type CoordinationTimelineProps = {
  messages: OrchestratorMessageRecord[];
  members: TeamCanvasMember[];
  selectedSessionId: string | null;
  onSelectSession: (sessionId: string) => void;
  /** The handle the pane is dragged by. */
  grip?: ReactNode;
};

function memberLabel(member: TeamCanvasMember): string {
  if (member.name?.trim()) return member.name.trim();
  if (member.role === "lead") return "Lead";
  if (member.role) return member.role.charAt(0).toUpperCase() + member.role.slice(1);
  return "Member";
}

export function CoordinationTimeline({
  messages,
  members,
  selectedSessionId,
  onSelectSession,
  grip,
}: CoordinationTimelineProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const rowRefs = useRef(new Map<string, HTMLLIElement>());
  const [filterSelected, setFilterSelected] = useState(false);

  const memberNames = useMemo(() => {
    const map = new Map<string, string>();
    for (const m of members) map.set(m.sessionId, memberLabel(m));
    return map;
  }, [members]);

  // Reset filter toggle if selection is cleared.
  useEffect(() => {
    if (!selectedSessionId) setFilterSelected(false);
  }, [selectedSessionId]);

  const visibleMessages = useMemo(() => {
    if (!filterSelected || !selectedSessionId) return messages;
    return messages.filter(
      (m) =>
        m.fromSessionId === selectedSessionId ||
        m.toSessionId === selectedSessionId ||
        m.relayToSessionId === selectedSessionId
    );
  }, [messages, filterSelected, selectedSessionId]);

  const lastId = visibleMessages[visibleMessages.length - 1]?.id;
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const atBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
    if (atBottom) el.scrollTop = el.scrollHeight;
  }, [lastId]);

  // When the user selects a member node, scroll to their latest message once.
  useEffect(() => {
    if (!selectedSessionId || filterSelected) return;
    for (let i = visibleMessages.length - 1; i >= 0; i -= 1) {
      const m = visibleMessages[i];
      if (
        m.fromSessionId !== selectedSessionId &&
        m.toSessionId !== selectedSessionId &&
        m.relayToSessionId !== selectedSessionId
      ) {
        continue;
      }
      const row = rowRefs.current.get(m.id);
      if (!row) return;
      row.scrollIntoView({
        behavior: document.documentElement.dataset.motion === "off" ? "auto" : "smooth",
        block: "center",
      });
      return;
    }
    // Intentionally keyed on selection changes rather than message arrivals.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedSessionId]);

  const selectedName = selectedSessionId ? memberNames.get(selectedSessionId) : undefined;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex h-8 shrink-0 items-center justify-between gap-2 border-b border-border/60 px-3">
        <div className="flex shrink-0 items-center gap-2">
          {grip}
          <span className="font-mono text-meta uppercase tracking-[0.1em] text-muted-foreground">
            Timeline
          </span>
          <span className="font-mono text-micro tabular-nums text-muted-foreground/75">
            {visibleMessages.length}
          </span>
        </div>

        {selectedSessionId && selectedName ? (
          <button
            type="button"
            onClick={() => setFilterSelected((v) => !v)}
            title={
              filterSelected
                ? `Showing only ${selectedName}. Click to show all`
                : `Filter timeline to ${selectedName}`
            }
            className={cn(
              "min-w-0 max-w-full truncate whitespace-nowrap rounded-full border px-2 py-0.5 text-micro transition-colors focus-ring",
              filterSelected
                ? "border-primary/50 bg-primary/15 text-primary"
                : "border-border/60 text-muted-foreground hover:bg-hover hover:text-foreground"
            )}
          >
            {filterSelected ? `Only ${selectedName}` : `Filter: ${selectedName}`}
          </button>
        ) : null}
      </div>

      {visibleMessages.length === 0 ? (
        <div className="flex flex-1 items-center justify-center px-4 text-center text-xs text-muted-foreground">
          {filterSelected
            ? "No messages for this member yet."
            : "Nothing on the log yet."}
        </div>
      ) : (
        <div ref={scrollRef} className="min-h-0 flex-1 select-text overflow-y-auto px-3 py-2.5">
          <ul className="flex flex-col gap-2.5">
            {visibleMessages.map((msg) => {
              const fromLabel =
                msg.fromName ||
                (msg.fromSessionId ? memberNames.get(msg.fromSessionId) : undefined) ||
                (msg.kind === "user" ? "You" : "Orchestrator");
              const toLabel =
                msg.toName ||
                (msg.toSessionId ? memberNames.get(msg.toSessionId) : undefined) ||
                "";
              const relayLabel = msg.relayToSessionId
                ? memberNames.get(msg.relayToSessionId) || msg.relayToSessionId
                : "";
              const canSelectFrom = Boolean(
                msg.fromSessionId && memberNames.has(msg.fromSessionId)
              );
              const canSelectTo = Boolean(
                msg.toSessionId && memberNames.has(msg.toSessionId)
              );
              const canSelectRelay = Boolean(
                msg.relayToSessionId && memberNames.has(msg.relayToSessionId)
              );
              const involves =
                selectedSessionId !== null &&
                (msg.fromSessionId === selectedSessionId ||
                  msg.toSessionId === selectedSessionId ||
                  msg.relayToSessionId === selectedSessionId);
              const kindColor = messageKindColor(msg.kind);

              return (
                <li
                  key={msg.id}
                  ref={(el) => {
                    if (el) rowRefs.current.set(msg.id, el);
                    else rowRefs.current.delete(msg.id);
                  }}
                  className={cn(
                    "flex gap-2 rounded-lg px-2 py-1.5 transition-colors",
                    involves ? "bg-accent/50" : "hover:bg-hover"
                  )}
                >
                  <span
                    className="mt-[6px] size-1.5 shrink-0 rounded-full"
                    style={{ background: kindColor }}
                  />

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5">
                      <button
                        type="button"
                        disabled={!canSelectFrom}
                        onClick={() => canSelectFrom && onSelectSession(msg.fromSessionId)}
                        className="text-xs font-semibold text-foreground hover:underline disabled:cursor-default disabled:no-underline"
                      >
                        {fromLabel}
                      </button>

                      {toLabel ? (
                        <>
                          <span className="text-meta text-muted-foreground">→</span>
                          <button
                            type="button"
                            disabled={!canSelectTo}
                            onClick={() => canSelectTo && onSelectSession(msg.toSessionId)}
                            className="text-xs font-semibold text-foreground hover:underline disabled:cursor-default disabled:no-underline"
                          >
                            {toLabel}
                          </button>
                        </>
                      ) : null}

                      <span
                        className="font-mono text-micro uppercase tracking-[0.08em]"
                        style={{ color: kindColor }}
                      >
                        {messageKindLabel(msg.kind)}
                      </span>

                      <span className="ml-auto shrink-0 font-mono text-micro text-muted-foreground/80">
                        {formatTime(msg.ts)}
                      </span>
                    </div>

                    {relayLabel ? (
                      <div className="mt-0.5 flex items-center gap-1 text-meta text-muted-foreground">
                        <CornerDownRight className="size-3 shrink-0 text-status-waiting" />
                        <span>Relay to</span>
                        <button
                          type="button"
                          disabled={!canSelectRelay}
                          onClick={() =>
                            canSelectRelay &&
                            msg.relayToSessionId &&
                            onSelectSession(msg.relayToSessionId)
                          }
                          className="font-medium text-foreground/90 hover:underline disabled:cursor-default disabled:no-underline"
                        >
                          {relayLabel}
                        </button>
                      </div>
                    ) : null}

                    <ChatMarkdown
                      source={msg.body}
                      className="mt-0.5 space-y-1 text-xs leading-snug text-foreground/90"
                    />
                    {msg.artifacts?.length ? (
                      <ul className="mt-1 flex flex-wrap gap-1">
                        {msg.artifacts.map((a) => (
                          <li
                            key={a}
                            className="max-w-full truncate rounded bg-secondary/70 px-1.5 py-px font-mono text-micro text-muted-foreground"
                            title={a}
                          >
                            {a}
                          </li>
                        ))}
                      </ul>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}

export default CoordinationTimeline;
