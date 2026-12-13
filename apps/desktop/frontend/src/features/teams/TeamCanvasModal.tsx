import { useCallback, useEffect, useMemo, useState } from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { Call } from "@wailsio/runtime";
import {
  ArrowUpRight,
  CornerDownRight,
  Network,
  Pause,
  Play,
  Send,
  ShieldCheck,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { PauseTeam, ResumeTeam, SetTeamApprovalMode } from "../../../wailsjs/go/main/App";
import { EventsOn } from "../../../wailsjs/runtime/runtime";
import { Button } from "@/components/ui/button";
import { Dialog, DialogOverlay } from "@/components/ui/dialog";
import { WithTooltip } from "@/components/ui/tooltip";
import { PortalZoom } from "@/lib/portalZoom";
import { focusSession } from "@/lib/sessions";
import { cn } from "@/lib/utils";
import { useUI } from "@/store/ui";
import { adapterLabel, type AgentCLIOption } from "./adapterLabels";
import { CoordinationTimeline } from "./CoordinationTimeline";
import type { TeamMessageKind, TeamMessageRecord } from "./graphGeometry";
import type { TeamRoleOpt } from "./TeamEditorDialog";
import { TeamGateBar } from "./TeamGateBar";
import { TeamGraph } from "./TeamGraph";
import {
  STATUS_COLOR,
  resolveMemberNodeStatus,
  type TeamCanvasMember,
} from "./TeamNode";
import { refreshTeams, type TeamItem } from "./useTeams";

export type TeamCanvasModalProps = {
  open: boolean;
  team: TeamItem;
  accent?: string;
  roles: TeamRoleOpt[];
  clis: AgentCLIOption[];
  onClose: () => void;
};

const VALID_KINDS = new Set<TeamMessageKind>(["message", "report", "user", "relay"]);

function normalizeMessage(raw: unknown): TeamMessageRecord | null {
  const item = Array.isArray(raw) ? raw[0] : raw;
  if (!item || typeof item !== "object") return null;
  const r = item as Partial<TeamMessageRecord>;
  if (!r.id || !r.teamId) return null;
  const kind: TeamMessageKind =
    r.kind && VALID_KINDS.has(r.kind) ? r.kind : "message";
  return {
    id: String(r.id),
    teamId: String(r.teamId),
    fromSessionId: String(r.fromSessionId || ""),
    toSessionId: String(r.toSessionId || ""),
    fromName: r.fromName ? String(r.fromName) : undefined,
    toName: r.toName ? String(r.toName) : undefined,
    kind,
    body: String(r.body || ""),
    relayToSessionId: r.relayToSessionId ? String(r.relayToSessionId) : undefined,
    ts: typeof r.ts === "number" && Number.isFinite(r.ts) ? r.ts : Date.now(),
  };
}

function upsertMessage(
  list: TeamMessageRecord[],
  incoming: TeamMessageRecord
): TeamMessageRecord[] {
  const idx = list.findIndex((m) => m.id === incoming.id);
  if (idx >= 0) {
    const next = list.slice();
    next[idx] = incoming;
    return next;
  }
  const next = [...list, incoming];
  next.sort((a, b) => a.ts - b.ts);
  return next;
}

function memberDisplayName(member: TeamCanvasMember, roles: TeamRoleOpt[]): string {
  if (member.name?.trim()) return member.name.trim();
  if (member.role === "lead") return "Lead";
  const hit = roles.find((r) => r.id === member.roleId || r.name === member.role);
  if (hit?.label) return hit.label;
  if (member.role && member.role !== "member") {
    return member.role.charAt(0).toUpperCase() + member.role.slice(1);
  }
  return "Member";
}

function teamStatusLabel(status: string, hasGate: boolean): { text: string; tone: string } {
  if (hasGate || status === "awaiting-approval") {
    return { text: "Awaiting approval", tone: "text-amber-500" };
  }
  if (status === "paused") return { text: "Paused", tone: "text-muted-foreground" };
  if (status === "done") return { text: "Done", tone: "text-emerald-500" };
  if (status === "cancelled") return { text: "Cancelled", tone: "text-muted-foreground" };
  if (status === "archived") return { text: "Archived", tone: "text-muted-foreground" };
  return { text: "Active", tone: "text-sky-500" };
}

export function TeamCanvasModal({
  open,
  team,
  accent,
  roles,
  clis,
  onClose,
}: TeamCanvasModalProps) {
  const paneAnimations = useUI((s) => s.paneAnimations);
  const members = team.members as TeamCanvasMember[];

  const activeMembers = useMemo(
    () => members.filter((m) => m.state !== "dismissed"),
    [members]
  );

  const [messages, setMessages] = useState<TeamMessageRecord[]>([]);
  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(
    () => team.leadSessionId || members[0]?.sessionId || null
  );
  const [targetSessionId, setTargetSessionId] = useState<string>(
    () => team.leadSessionId || activeMembers[0]?.sessionId || ""
  );
  const [relayToSessionId, setRelayToSessionId] = useState<string>("");
  const [draftBody, setDraftBody] = useState("");
  const [sending, setSending] = useState(false);

  // Sync selection & composer target when team changes or opens.
  useEffect(() => {
    if (!open) return;
    const defaultId =
      team.leadSessionId || activeMembers[0]?.sessionId || members[0]?.sessionId || null;
    setSelectedSessionId((cur) =>
      cur && members.some((m) => m.sessionId === cur) ? cur : defaultId
    );
    setTargetSessionId((cur) =>
      cur && activeMembers.some((m) => m.sessionId === cur)
        ? cur
        : team.leadSessionId || activeMembers[0]?.sessionId || ""
    );
    setRelayToSessionId((cur) =>
      cur && activeMembers.some((m) => m.sessionId === cur) ? cur : ""
    );
  }, [open, team.id, team.leadSessionId, activeMembers, members]);

  // Load history and subscribe to live `team:message` events only while open.
  useEffect(() => {
    if (!open) return;
    let cancelled = false;

    void Call.ByName("main.App.ListTeamMessages", team.id)
      .then((res) => {
        if (cancelled) return;
        const rows = Array.isArray(res) ? res : [];
        const normalized = rows
          .map(normalizeMessage)
          .filter((m): m is TeamMessageRecord => m !== null)
          .sort((a, b) => a.ts - b.ts);
        setMessages(normalized);
      })
      .catch(() => {
        if (!cancelled) setMessages([]);
      });

    const off = EventsOn("team:message", (raw: unknown) => {
      const msg = normalizeMessage(raw);
      if (!msg || msg.teamId !== team.id) return;
      setMessages((prev) => upsertMessage(prev, msg));
    });

    return () => {
      cancelled = true;
      off?.();
    };
  }, [open, team.id]);

  const handleSelectSession = useCallback(
    (sessionId: string) => {
      setSelectedSessionId(sessionId);
      const isActive = activeMembers.some((m) => m.sessionId === sessionId);
      if (isActive) {
        setTargetSessionId(sessionId);
        if (relayToSessionId === sessionId) setRelayToSessionId("");
      }
    },
    [activeMembers, relayToSessionId]
  );

  const handleJumpToSession = useCallback(
    (sessionId: string) => {
      void focusSession(sessionId);
      onClose();
    },
    [onClose]
  );

  const sendTeamMessage = useCallback(
    async (toId: string, body: string, relayId: string): Promise<boolean> => {
      const trimmed = body.trim();
      if (!toId || !trimmed) return false;
      try {
        const res = await Call.ByName(
          "main.App.SendTeamMessage",
          team.id,
          toId,
          trimmed,
          relayId
        );
        const maybeMsg = normalizeMessage(res);
        if (maybeMsg && maybeMsg.teamId === team.id) {
          setMessages((prev) => upsertMessage(prev, maybeMsg));
        }
        return true;
      } catch (err) {
        toast.error(
          String((err as { message?: string })?.message || err || "Could not send team message")
        );
        return false;
      }
    },
    [team.id]
  );

  const handleSendRelayFromGraph = useCallback(
    (fromSessionId: string, targetRelayId: string, body: string) =>
      sendTeamMessage(fromSessionId, body, targetRelayId),
    [sendTeamMessage]
  );

  const handleComposerSubmit = async () => {
    if (!targetSessionId || !draftBody.trim() || sending) return;
    const effectiveRelay =
      relayToSessionId && relayToSessionId !== targetSessionId ? relayToSessionId : "";
    setSending(true);
    try {
      const ok = await sendTeamMessage(targetSessionId, draftBody, effectiveRelay);
      if (ok) {
        setDraftBody("");
        setRelayToSessionId("");
      }
    } finally {
      setSending(false);
    }
  };

  if (!open) return null;

  const selectedMember = selectedSessionId
    ? members.find((m) => m.sessionId === selectedSessionId) ?? null
    : null;
  const selectedStatus = selectedMember
    ? resolveMemberNodeStatus(selectedMember.state, paneAnimations[selectedMember.sessionId])
    : null;

  const gated = team.approvalMode === "gated";
  const paused = team.status === "paused";
  const teamActive =
    team.status !== "done" && team.status !== "archived" && team.status !== "cancelled";
  const statusChip = teamStatusLabel(team.status, Boolean(team.openGate));
  const relayOptions = activeMembers.filter((m) => m.sessionId !== targetSessionId);

  return (
    <Dialog open={open} onOpenChange={(next) => (!next ? onClose() : undefined)}>
      <DialogPrimitive.Portal>
        <DialogOverlay />
        <DialogPrimitive.Content
          aria-describedby={undefined}
          className="motion-dialog-content fixed inset-0 z-50 m-auto h-[min(86vh,54rem)] w-[min(72rem,calc(100vw-2rem))] bg-transparent p-0 shadow-none outline-none"
        >
          <PortalZoom className="relative flex h-full w-full flex-col overflow-hidden rounded-xl border border-border/80 bg-popover text-popover-foreground shadow-[0_24px_64px_rgba(0,0,0,0.48)]">
            {/* Header */}
            <header className="flex h-12 shrink-0 items-center gap-3 border-b border-border/80 bg-card/60 px-4">
              <div className="flex min-w-0 items-center gap-2.5">
                <Network
                  className="size-4 shrink-0"
                  style={accent ? { color: accent } : undefined}
                />
                <DialogPrimitive.Title className="truncate text-[14.5px] font-semibold tracking-tight text-foreground">
                  {team.title}
                </DialogPrimitive.Title>
                <span className="hidden shrink-0 rounded-full border border-border/70 bg-secondary/60 px-2 py-0.5 font-mono text-[10px] text-muted-foreground sm:inline">
                  {members.length} member{members.length === 1 ? "" : "s"}
                  {activeMembers.length !== members.length
                    ? ` · ${activeMembers.length} active`
                    : ""}
                </span>
                <span className={cn("shrink-0 text-[11.5px] font-medium", statusChip.tone)}>
                  {statusChip.text}
                </span>
              </div>

              <div className="flex-1" />

              <div className="flex items-center gap-1.5">
                {teamActive ? (
                  <WithTooltip label={gated ? "Switch to autonomous" : "Switch to gated"}>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="h-7 gap-1.5 px-2 text-[11.5px] text-muted-foreground hover:text-foreground"
                      onClick={() =>
                        void SetTeamApprovalMode(team.id, gated ? "autonomous" : "gated")
                          .then(() => refreshTeams())
                          .catch((e) =>
                            toast.error(
                              String((e as { message?: string })?.message || e || "Failed")
                            )
                          )
                      }
                    >
                      <ShieldCheck className="size-3.5" />
                      {gated ? "Gated" : "Autonomous"}
                    </Button>
                  </WithTooltip>
                ) : null}

                {teamActive ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="h-7 gap-1.5 px-2 text-[11.5px] text-muted-foreground hover:text-foreground"
                    onClick={() =>
                      void (paused ? ResumeTeam(team.id) : PauseTeam(team.id))
                        .then(() => refreshTeams())
                        .catch((e) =>
                          toast.error(
                            String((e as { message?: string })?.message || e || "Failed")
                          )
                        )
                    }
                  >
                    {paused ? <Play className="size-3.5" /> : <Pause className="size-3.5" />}
                    {paused ? "Resume" : "Pause"}
                  </Button>
                ) : null}

                {team.leadSessionId ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-7 gap-1 px-2.5 text-[11.5px]"
                    onClick={() => handleJumpToSession(team.leadSessionId!)}
                  >
                    Lead session
                    <ArrowUpRight className="size-3.5" />
                  </Button>
                ) : null}

                <DialogPrimitive.Close
                  aria-label="Close"
                  className="ml-1 inline-flex size-7 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <X className="size-4" />
                </DialogPrimitive.Close>
              </div>
            </header>

            {/* Open approval gate banner */}
            {team.openGate ? (
              <div className="shrink-0 border-b border-border/70 bg-card/40 px-4 py-2">
                <TeamGateBar
                  gate={team.openGate}
                  memberLabel={
                    members.find((m) => m.sessionId === team.openGate?.sessionId)?.name ||
                    undefined
                  }
                  onResolved={() => void refreshTeams()}
                />
              </div>
            ) : null}

            {/* Split Mission Control workspace: Graph (left) + Timeline & Composer (right) */}
            <div className="flex min-h-0 flex-1">
              <div className="flex min-w-0 flex-1 flex-col">
                {selectedMember && selectedStatus ? (
                  <div className="flex h-8 shrink-0 items-center gap-2 border-b border-border/60 bg-card/40 px-3 text-[11.5px]">
                    <span
                      className="size-1.5 shrink-0 rounded-full"
                      style={{ background: STATUS_COLOR[selectedStatus.tone] }}
                    />
                    <span className="truncate font-semibold text-foreground">
                      {memberDisplayName(selectedMember, roles)}
                    </span>
                    <span className="shrink-0 font-mono text-[9.5px] uppercase tracking-[0.06em] text-muted-foreground">
                      {selectedMember.role}
                    </span>
                    {selectedMember.adapterId ? (
                      <span className="hidden shrink-0 text-[11px] text-muted-foreground sm:inline">
                        · {adapterLabel(clis, selectedMember.adapterId)}
                      </span>
                    ) : null}
                    <span className="text-muted-foreground/75">· {selectedStatus.label}</span>
                    <div className="flex-1" />
                    <button
                      type="button"
                      onClick={() => handleJumpToSession(selectedMember.sessionId)}
                      className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium text-primary hover:bg-primary/10"
                    >
                      Jump to session
                      <ArrowUpRight className="size-3" />
                    </button>
                  </div>
                ) : null}

                <div className="min-h-0 flex-1">
                  <TeamGraph
                    teamId={team.id}
                    leadSessionId={team.leadSessionId}
                    accent={accent}
                    members={members}
                    messages={messages}
                    roles={roles}
                    clis={clis}
                    selectedSessionId={selectedSessionId}
                    onSelectSession={handleSelectSession}
                    onJumpToSession={handleJumpToSession}
                    onSendRelay={handleSendRelayFromGraph}
                  />
                </div>
              </div>

              <aside className="flex w-[22rem] shrink-0 flex-col border-l border-border/80 bg-card/35">
                <CoordinationTimeline
                  messages={messages}
                  members={members}
                  selectedSessionId={selectedSessionId}
                  onSelectSession={handleSelectSession}
                />

                {/* Quick direct message & relay composer */}
                <form
                  className="shrink-0 space-y-2 border-t border-border/80 bg-card/70 p-3"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void handleComposerSubmit();
                  }}
                >
                  <div className="grid grid-cols-2 gap-1.5">
                    <label className="flex flex-col gap-1">
                      <span className="font-mono text-[9px] uppercase tracking-[0.08em] text-muted-foreground">
                        To member
                      </span>
                      <select
                        value={targetSessionId}
                        disabled={activeMembers.length === 0 || sending}
                        onChange={(e) => {
                          const next = e.target.value;
                          setTargetSessionId(next);
                          setSelectedSessionId(next);
                          if (relayToSessionId === next) setRelayToSessionId("");
                        }}
                        className="h-7 w-full rounded-md border border-input/90 bg-background/80 px-2 text-[11.5px] text-foreground outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/25"
                      >
                        {activeMembers.length === 0 ? (
                          <option value="">No active members</option>
                        ) : (
                          activeMembers.map((m) => (
                            <option key={m.sessionId} value={m.sessionId}>
                              {memberDisplayName(m, roles)}
                            </option>
                          ))
                        )}
                      </select>
                    </label>

                    <label className="flex flex-col gap-1">
                      <span className="flex items-center gap-1 font-mono text-[9px] uppercase tracking-[0.08em] text-muted-foreground">
                        <CornerDownRight className="size-2.5" />
                        Relay to
                      </span>
                      <select
                        value={relayToSessionId}
                        disabled={relayOptions.length === 0 || sending}
                        onChange={(e) => setRelayToSessionId(e.target.value)}
                        className="h-7 w-full rounded-md border border-input/90 bg-background/80 px-2 text-[11.5px] text-foreground outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/25"
                      >
                        <option value="">Direct (no relay)</option>
                        {relayOptions.map((m) => (
                          <option key={m.sessionId} value={m.sessionId}>
                            {memberDisplayName(m, roles)}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>

                  <div className="flex items-end gap-1.5">
                    <textarea
                      rows={2}
                      value={draftBody}
                      disabled={activeMembers.length === 0 || sending}
                      onChange={(e) => setDraftBody(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && !e.shiftKey) {
                          e.preventDefault();
                          void handleComposerSubmit();
                        }
                      }}
                      placeholder={
                        relayToSessionId
                          ? "Relay instruction… (Enter to send)"
                          : "Message member… (Enter to send)"
                      }
                      className="min-h-[54px] max-h-[120px] flex-1 resize-none rounded-lg border border-input/90 bg-background/70 px-2.5 py-1.5 text-[12px] leading-snug text-foreground placeholder:text-muted-foreground/70 outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/25 disabled:opacity-50"
                    />
                    <Button
                      type="submit"
                      size="icon"
                      disabled={!targetSessionId || !draftBody.trim() || sending}
                      aria-label="Send team message"
                      className="size-8 shrink-0"
                    >
                      <Send className="size-3.5" />
                    </Button>
                  </div>
                </form>
              </aside>
            </div>
          </PortalZoom>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </Dialog>
  );
}

export default TeamCanvasModal;
