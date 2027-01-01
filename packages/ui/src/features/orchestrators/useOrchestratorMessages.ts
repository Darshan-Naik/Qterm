import { useCallback, useEffect, useState } from "react";
import { Call } from "@/engine/runtime";
import { toast } from "sonner";
import { EventsOn } from "../../../wailsjs/runtime/runtime";
import { ORCHESTRATOR_MESSAGE_KINDS, type OrchestratorMessageKind, type OrchestratorMessageRecord } from "./graphGeometry";

const VALID_KINDS = new Set<OrchestratorMessageKind>(ORCHESTRATOR_MESSAGE_KINDS);

function normalizeMessage(raw: unknown): OrchestratorMessageRecord | null {
  const item = Array.isArray(raw) ? raw[0] : raw;
  if (!item || typeof item !== "object") return null;
  const r = item as Partial<OrchestratorMessageRecord>;
  if (!r.id || !r.orchestratorId) return null;
  const kind: OrchestratorMessageKind = r.kind && VALID_KINDS.has(r.kind) ? r.kind : "note";
  return {
    id: String(r.id),
    orchestratorId: String(r.orchestratorId),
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

function upsertMessage(list: OrchestratorMessageRecord[], incoming: OrchestratorMessageRecord): OrchestratorMessageRecord[] {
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

/** An orchestrator's full coordination log, live while mounted, plus a way to message a member. */
export function useOrchestratorMessages(orchestratorId: string) {
  const [messages, setMessages] = useState<OrchestratorMessageRecord[]>([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void Call.ByName("main.App.ListOrchestratorMessages", orchestratorId)
      .then((res) => {
        if (cancelled) return;
        const rows = Array.isArray(res) ? res : [];
        setMessages(
          rows
            .map(normalizeMessage)
            .filter((m): m is OrchestratorMessageRecord => m !== null)
            .sort((a, b) => a.ts - b.ts)
        );
      })
      .catch(() => {
        if (!cancelled) setMessages([]);
      })
      .finally(() => {
        if (!cancelled) setLoaded(true);
      });
    const off = EventsOn("orchestrator:message", (raw: unknown) => {
      const msg = normalizeMessage(raw);
      if (!msg || msg.orchestratorId !== orchestratorId) return;
      setMessages((prev) => upsertMessage(prev, msg));
    });
    return () => {
      cancelled = true;
      off?.();
    };
  }, [orchestratorId]);

  const send = useCallback(
    async (toId: string, body: string, relayId: string): Promise<boolean> => {
      const trimmed = body.trim();
      if (!toId || !trimmed) return false;
      try {
        const res = await Call.ByName("main.App.SendOrchestratorMessage", orchestratorId, toId, trimmed, relayId);
        const msg = normalizeMessage(res);
        if (msg && msg.orchestratorId === orchestratorId) setMessages((prev) => upsertMessage(prev, msg));
        return true;
      } catch (err) {
        toast.error(String((err as { message?: string })?.message || err || "Could not send"));
        return false;
      }
    },
    [orchestratorId]
  );

  return { messages, loaded, send };
}
