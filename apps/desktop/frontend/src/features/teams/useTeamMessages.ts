import { useCallback, useEffect, useState } from "react";
import { Call } from "@wailsio/runtime";
import { toast } from "sonner";
import { EventsOn } from "../../../wailsjs/runtime/runtime";
import { TEAM_MESSAGE_KINDS, type TeamMessageKind, type TeamMessageRecord } from "./graphGeometry";

const VALID_KINDS = new Set<TeamMessageKind>(TEAM_MESSAGE_KINDS);

function normalizeMessage(raw: unknown): TeamMessageRecord | null {
  const item = Array.isArray(raw) ? raw[0] : raw;
  if (!item || typeof item !== "object") return null;
  const r = item as Partial<TeamMessageRecord>;
  if (!r.id || !r.teamId) return null;
  const kind: TeamMessageKind = r.kind && VALID_KINDS.has(r.kind) ? r.kind : "note";
  return {
    id: String(r.id),
    teamId: String(r.teamId),
    fromSessionId: String(r.fromSessionId || ""),
    toSessionId: String(r.toSessionId || ""),
    fromName: r.fromName ? String(r.fromName) : undefined,
    toName: r.toName ? String(r.toName) : undefined,
    kind,
    body: String(r.body || ""),
    artifacts: Array.isArray(r.artifacts) ? r.artifacts.map(String) : undefined,
    relayToSessionId: r.relayToSessionId ? String(r.relayToSessionId) : undefined,
    ts: typeof r.ts === "number" && Number.isFinite(r.ts) ? r.ts : Date.now(),
  };
}

function upsertMessage(list: TeamMessageRecord[], incoming: TeamMessageRecord): TeamMessageRecord[] {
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

/** A team's full coordination log, live while mounted, plus a way to message a member. */
export function useTeamMessages(teamId: string) {
  const [messages, setMessages] = useState<TeamMessageRecord[]>([]);

  useEffect(() => {
    let cancelled = false;
    void Call.ByName("main.App.ListTeamMessages", teamId)
      .then((res) => {
        if (cancelled) return;
        const rows = Array.isArray(res) ? res : [];
        setMessages(
          rows
            .map(normalizeMessage)
            .filter((m): m is TeamMessageRecord => m !== null)
            .sort((a, b) => a.ts - b.ts)
        );
      })
      .catch(() => {
        if (!cancelled) setMessages([]);
      });
    const off = EventsOn("team:message", (raw: unknown) => {
      const msg = normalizeMessage(raw);
      if (!msg || msg.teamId !== teamId) return;
      setMessages((prev) => upsertMessage(prev, msg));
    });
    return () => {
      cancelled = true;
      off?.();
    };
  }, [teamId]);

  const send = useCallback(
    async (toId: string, body: string, relayId: string): Promise<boolean> => {
      const trimmed = body.trim();
      if (!toId || !trimmed) return false;
      try {
        const res = await Call.ByName("main.App.SendTeamMessage", teamId, toId, trimmed, relayId);
        const msg = normalizeMessage(res);
        if (msg && msg.teamId === teamId) setMessages((prev) => upsertMessage(prev, msg));
        return true;
      } catch (err) {
        toast.error(String((err as { message?: string })?.message || err || "Could not send"));
        return false;
      }
    },
    [teamId]
  );

  return { messages, send };
}
