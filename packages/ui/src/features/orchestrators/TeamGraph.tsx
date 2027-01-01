import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import {
  ArrowRight,
  LayoutGrid,
  MessageSquare,
  Minus,
  Plus,
  Scan,
  Send,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { readDeviceRecord, writeDevice, writeDeviceJSON } from "@/lib/deviceStore";
import { readMotionLevel } from "@/lib/motion";
import { cn } from "@/lib/utils";
import { useUI } from "@/store/ui";
import { adapterLabel, type AgentCLIOption } from "./adapterLabels";
import {
  GAP_X,
  GAP_Y,
  HIT_SLOP,
  NODE_H,
  NODE_W,
  ROOT_ID,
  approxLength,
  computeBounds,
  cubicBetween,
  fitViewportToBounds,
  hitTestNode,
  layoutTeamMembers,
  messageEnds,
  messageKindColor,
  midpointOf,
  pairKey,
  previewMessageBody,
  screenToCanvas,
  zoomViewportAround,
  type Point,
  type OrchestratorMessageRecord,
  type ViewportTransform,
} from "./graphGeometry";
import { SparkLayer, type SparkItem } from "./SparkLayer";
import type { OrchestratorRoleOpt } from "./OrchestratorEditorDialog";
import type { NodePing } from "./ArrivalPing";
import { STATUS_COLOR, memberStatus } from "./memberStatus";
import { teamOf } from "./team";
import { TeamNode, type ConnectRole, type NodeTrafficStats, type TeamCanvasMember } from "./TeamNode";
import { TeamRootNode } from "./TeamRootNode";

const STORAGE_PREFIX = "qterm.teamGraphPos.";
const CHATTER_BOW = 28;
const PING_MS = 2900;
const MAX_SPARKS = 40;
const WARM_MS = 45_000;
const INTENT_MS = 3 * 60_000;

type GraphLink = {
  key: string;
  a: string;
  b: string;
  bow: number;
  reporting: boolean;
  count: number;
  ab: number;
  ba: number;
  last: OrchestratorMessageRecord | null;
  lastForward: boolean;
};

type RelayIntent = {
  key: string;
  fromId: string;
  toId: string;
  at: number;
};

type DragCable = {
  fromId: string;
  at: Point;
  overId: string | null;
};

type PendingRelayDraft = {
  fromId: string;
  toId: string;
};

export type TeamGraphProps = {
  orchestratorId: string;
  title: string;
  status: { text: string; tone: string };
  leadSessionId?: string;
  accent?: string;
  members: TeamCanvasMember[];
  messages: OrchestratorMessageRecord[];
  roles: OrchestratorRoleOpt[];
  clis: AgentCLIOption[];
  selectedSessionId: string | null;
  briefOpen: boolean;
  onOpenBrief: () => void;
  onSelectSession: (sessionId: string) => void;
  onJumpToSession: (sessionId: string) => void;
  /** Absent while a bot owns the team and steers it itself. */
  onSendRelay?: (fromSessionId: string, relayToSessionId: string, body: string) => Promise<boolean>;
};

function readPersistedPositions(orchestratorId: string): Record<string, Point> {
  const saved = Object.entries(readDeviceRecord<Partial<Point> | null>(`${STORAGE_PREFIX}${orchestratorId}`));
  return Object.fromEntries(
    saved.flatMap(([id, at]) =>
      Number.isFinite(at?.x) && Number.isFinite(at?.y) ? [[id, { x: at!.x as number, y: at!.y as number }]] : []
    )
  );
}

function writePersistedPositions(orchestratorId: string, positions: Record<string, Point>) {
  const key = `${STORAGE_PREFIX}${orchestratorId}`;
  if (Object.keys(positions).length === 0) writeDevice(key, null);
  else writeDeviceJSON(key, positions);
}

function roleLabelOf(member: TeamCanvasMember, roles: OrchestratorRoleOpt[]): string {
  if (member.role === "lead") return "Lead";
  const hit = roles.find((r) => r.id === member.roleId || r.name === member.role);
  if (hit?.label) return hit.label;
  if (member.role && member.role !== "member") {
    return member.role.charAt(0).toUpperCase() + member.role.slice(1);
  }
  return "Member";
}

function roleDescriptionOf(member: TeamCanvasMember, roles: OrchestratorRoleOpt[]): string | undefined {
  const hit = roles.find((r) => r.id === member.roleId || r.name === member.role);
  return hit?.description;
}

function roleIconOf(member: TeamCanvasMember, roles: OrchestratorRoleOpt[]): string | undefined {
  const hit = roles.find((r) => r.id === member.roleId || r.name === member.role);
  return hit?.icon;
}

function displayNameOf(member: TeamCanvasMember, roles: OrchestratorRoleOpt[]): string {
  return member.name?.trim() || roleLabelOf(member, roles);
}

export function TeamGraph({
  orchestratorId,
  title,
  status,
  leadSessionId,
  accent,
  members,
  messages,
  roles,
  clis,
  selectedSessionId,
  briefOpen,
  onOpenBrief,
  onSelectSession,
  onJumpToSession,
  onSendRelay,
}: TeamGraphProps) {
  const team = useMemo(() => teamOf(members, leadSessionId), [members, leadSessionId]);
  // One string, so the graph is only drawn again when someone starts or stops.
  const workingIds = useUI((s) =>
    team.members.map((m) => (memberStatus(team, m, s).tone === "working" ? m.sessionId : "")).join()
  );
  const working = useMemo(() => new Set(workingIds.split(",").filter(Boolean)), [workingIds]);
  const paneRef = useRef<HTMLDivElement>(null);
  const [paneSize, setPaneSize] = useState({ w: 0, h: 0 });
  const [view, setView] = useState<ViewportTransform>({ x: 0, y: 0, k: 1 });
  const viewRef = useRef(view);
  viewRef.current = view;
  const [following, setFollowing] = useState(true);
  const [panning, setPanning] = useState(false);

  // Persisted node positions per orchestrator.
  const [positions, setPositions] = useState<Record<string, Point>>(() =>
    readPersistedPositions(orchestratorId)
  );
  const positionsRef = useRef(positions);
  positionsRef.current = positions;

  useEffect(() => {
    const loaded = readPersistedPositions(orchestratorId);
    positionsRef.current = loaded;
    setPositions(loaded);
    setFollowing(true);
  }, [orchestratorId]);

  const moveNode = useCallback((id: string, at: Point) => {
    const next = { ...positionsRef.current, [id]: at };
    positionsRef.current = next;
    setPositions(next);
  }, []);

  const commitPositions = useCallback(() => {
    writePersistedPositions(orchestratorId, positionsRef.current);
  }, [orchestratorId]);

  const resetPositions = useCallback(() => {
    positionsRef.current = {};
    setPositions({});
    writePersistedPositions(orchestratorId, {});
  }, [orchestratorId]);

  // Observe canvas container dimensions.
  useEffect(() => {
    const el = paneRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => {
      const rect = entry?.contentRect;
      if (rect) setPaneSize({ w: rect.width, h: rect.height });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Trackpad pan & ctrl/meta pinch-zoom around cursor (coalesced to one state update per frame).
  useEffect(() => {
    const el = paneRef.current;
    if (!el) return;
    let rafId = 0;
    let pendingDx = 0;
    let pendingDy = 0;
    let pendingZoom: { factor: number; cx: number; cy: number } | null = null;
    const flush = () => {
      rafId = 0;
      const dx = pendingDx;
      const dy = pendingDy;
      const zoom = pendingZoom;
      pendingDx = 0;
      pendingDy = 0;
      pendingZoom = null;
      if (dx !== 0 || dy !== 0 || zoom) {
        setView((v) => {
          let next = dx !== 0 || dy !== 0 ? { ...v, x: v.x - dx, y: v.y - dy } : v;
          if (zoom) next = zoomViewportAround(next, zoom.factor, zoom.cx, zoom.cy);
          return next;
        });
      }
    };
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      setFollowing(false);
      if (event.ctrlKey || event.metaKey) {
        const rect = el.getBoundingClientRect();
        const factor = Math.exp(-event.deltaY * 0.01);
        const cx = event.clientX - rect.left;
        const cy = event.clientY - rect.top;
        pendingZoom = pendingZoom
          ? { factor: pendingZoom.factor * factor, cx, cy }
          : { factor, cx, cy };
      } else {
        pendingDx += event.deltaX;
        pendingDy += event.deltaY;
      }
      if (!rafId) rafId = requestAnimationFrame(flush);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      el.removeEventListener("wheel", onWheel);
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, []);

  const layout = useMemo(
    () => layoutTeamMembers(members, leadSessionId, Math.max(paneSize.w - 64, 4 * NODE_W + 3 * GAP_X)),
    [members, leadSessionId, paneSize.w]
  );

  const memberById = useMemo(() => {
    const map = new Map<string, TeamCanvasMember>();
    for (const m of members) map.set(m.sessionId, m);
    return map;
  }, [members]);

  const rects = useMemo(() => {
    const out: Record<string, Point> = {};
    for (const node of layout.nodes) {
      out[node.sessionId] = positions[node.sessionId] ?? { x: node.x, y: node.y };
      if (node.tier === "lead") {
        out[ROOT_ID] = positions[ROOT_ID] ?? { x: node.x, y: node.y - NODE_H - GAP_Y };
      }
    }
    return out;
  }, [layout.nodes, positions]);

  const bounds = useMemo(() => computeBounds(rects), [rects]);
  const boundsKey = bounds
    ? `${bounds.minX},${bounds.minY},${bounds.maxX},${bounds.maxY}`
    : "";

  const fitNow = useCallback(() => {
    if (!bounds || paneSize.w <= 0 || paneSize.h <= 0) return;
    setView(fitViewportToBounds(bounds, paneSize.w, paneSize.h));
  }, [bounds, paneSize.w, paneSize.h]);

  useEffect(() => {
    if (following) fitNow();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [following, boundsKey, paneSize.w, paneSize.h]);

  const labelOf = useCallback(
    (sessionId: string) => {
      const m = memberById.get(sessionId);
      if (m) return displayNameOf(m, roles);
      return sessionId ? sessionId.slice(0, 8) : "You";
    },
    [memberById, roles]
  );

  // Build reporting + peer links with directional counts.
  const links = useMemo(() => {
    const map = new Map<string, GraphLink>();
    const lead = layout.nodes.find((node) => node.tier === "lead");
    const edges = lead ? [{ fromId: ROOT_ID, toId: lead.sessionId }, ...layout.edges] : layout.edges;
    for (const edge of edges) {
      const key = pairKey(edge.fromId, edge.toId);
      map.set(key, {
        key,
        a: edge.fromId,
        b: edge.toId,
        bow: 0,
        reporting: true,
        count: 0,
        ab: 0,
        ba: 0,
        last: null,
        lastForward: true,
      });
    }

    for (const msg of messages) {
      const ends = messageEnds(msg);
      if (!ends || !rects[ends.from] || !rects[ends.to]) continue;
      const { from, to } = ends;
      const key = pairKey(from, to);
      let link = map.get(key);
      if (!link) {
        const [a, b] = key.split("|") as [string, string];
        link = {
          key,
          a,
          b,
          bow: CHATTER_BOW,
          reporting: false,
          count: 0,
          ab: 0,
          ba: 0,
          last: null,
          lastForward: true,
        };
        map.set(key, link);
      }
      link.count += 1;
      link.last = msg;
      link.lastForward = link.a === from;
      if (link.lastForward) link.ab += 1;
      else link.ba += 1;
    }
    return map;
  }, [layout.nodes, layout.edges, messages, rects]);

  // Per-member traffic statistics for hover cards.
  const stats = useMemo(() => {
    const out: Record<string, NodeTrafficStats> = {};
    for (const m of members) out[m.sessionId] = { sent: 0, received: 0, last: null };
    for (const msg of messages) {
      const sender = msg.fromSessionId ? out[msg.fromSessionId] : undefined;
      const receiver = msg.toSessionId ? out[msg.toSessionId] : undefined;
      if (sender) {
        sender.sent += 1;
        sender.last = msg;
      }
      if (receiver) {
        receiver.received += 1;
        receiver.last = msg;
      }
    }
    return out;
  }, [members, messages]);

  // Slow clock tick so warm links cool and stale pending relays expire.
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 5000);
    return () => window.clearInterval(id);
  }, []);

  const releasedIds = useMemo(
    () => new Set(members.filter((m) => m.state === "dismissed").map((m) => m.sessionId)),
    [members]
  );

  // Sparks & arrival pings.
  const [sparks, setSparks] = useState<SparkItem[]>([]);
  const [pings, setPings] = useState<Record<string, NodePing>>({});
  const pingTimers = useRef(new Map<string, number>());

  useEffect(() => {
    const timers = pingTimers.current;
    return () => {
      for (const t of timers.values()) window.clearTimeout(t);
    };
  }, []);

  const triggerPing = useCallback(
    (sessionId: string, msg: OrchestratorMessageRecord) => {
      if (!sessionId) return;
      const next: NodePing = {
        key: `${msg.id}:${Date.now()}`,
        kind: msg.kind,
        fromLabel: msg.fromName || (msg.fromSessionId ? labelOf(msg.fromSessionId) : "You"),
        preview: previewMessageBody(msg.body),
      };
      setPings((prev) => ({ ...prev, [sessionId]: next }));
      const timers = pingTimers.current;
      window.clearTimeout(timers.get(sessionId));
      timers.set(
        sessionId,
        window.setTimeout(() => {
          timers.delete(sessionId);
          setPings((prev) => {
            if (prev[sessionId]?.key !== next.key) return prev;
            const copy = { ...prev };
            delete copy[sessionId];
            return copy;
          });
        }, PING_MS)
      );
    },
    [labelOf]
  );

  const geometryRef = useRef({ rects, links });
  geometryRef.current = { rects, links };

  const launchBatch = useCallback(
    (batch: OrchestratorMessageRecord[]) => {
      const motion = readMotionLevel();
      const perfNow = performance.now();
      const fresh: SparkItem[] = [];

      batch.forEach((msg, index) => {
        const { rects: at, links: allLinks } = geometryRef.current;
        const ends = messageEnds(msg);
        if (!ends) return;
        const { from, to } = ends;
        const link = allLinks.get(pairKey(from, to));
        const a = link ? at[link.a] : undefined;
        const b = link ? at[link.b] : undefined;

        if (!link || !a || !b || motion === "off") {
          if (at[to]) triggerPing(to, msg);
          return;
        }

        const simple = motion === "reduced";
        const length = approxLength(cubicBetween(a, b, link.bow));
        const duration = Math.min(1650, Math.max(680, 560 + length * 0.9)) * (simple ? 0.6 : 1);
        fresh.push({
          id: `${msg.id}:${perfNow}:${index}`,
          a: link.a,
          b: link.b,
          bow: link.bow,
          reverse: link.a !== from,
          toSessionId: to,
          color: messageKindColor(msg.kind),
          startAt: perfNow + index * 150,
          duration,
          message: msg,
          simple,
        });
      });

      if (fresh.length > 0) {
        setSparks((prev) => [...prev, ...fresh].slice(-MAX_SPARKS));
      }
    },
    [triggerPing]
  );

  const handleSparkArrive = useCallback(
    (spark: SparkItem) => {
      setSparks((prev) => prev.filter((s) => s.id !== spark.id));
      triggerPing(spark.toSessionId, spark.message);
    },
    [triggerPing]
  );

  // Fire sparks only for messages arriving after mount (historical messages stay quiet).
  const mountedAtRef = useRef(Date.now());
  const seenIdsRef = useRef(new Set<string>());
  const rectKey = Object.keys(rects).join(",");

  useEffect(() => {
    mountedAtRef.current = Date.now();
    seenIdsRef.current.clear();
    setSparks([]);
    setPings({});
  }, [orchestratorId]);

  useEffect(() => {
    const batch: OrchestratorMessageRecord[] = [];
    for (const msg of messages) {
      if (seenIdsRef.current.has(msg.id)) continue;
      const missingNode =
        (msg.fromSessionId && !rects[msg.fromSessionId]) ||
        (msg.toSessionId && !rects[msg.toSessionId]);
      if (missingNode && Date.now() - msg.ts < 3000) continue;
      seenIdsRef.current.add(msg.id);
      if (msg.ts >= mountedAtRef.current - 1500) {
        batch.push(msg);
      }
    }
    if (batch.length > 0) launchBatch(batch);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [messages, rectKey, launchBatch]);

  // Pending relay intents (from drag-to-relay or recent relay messages, cleared once delivered or expired).
  const [intents, setIntents] = useState<RelayIntent[]>([]);
  useEffect(() => {
    setIntents((prev) => {
      const next = prev.filter(
        (intent) =>
          nowMs - intent.at < INTENT_MS &&
          !messages.some(
            (m) =>
              m.fromSessionId === intent.fromId &&
              m.toSessionId === intent.toId &&
              m.ts >= intent.at
          )
      );
      return next.length === prev.length ? prev : next;
    });
  }, [messages, nowMs]);

  const activePendingRelays = useMemo(() => {
    const combined = new Map<string, RelayIntent>();
    for (const intent of intents) {
      combined.set(`${intent.fromId}|${intent.toId}`, intent);
    }
    for (const m of messages) {
      if (!m.relayToSessionId || !m.toSessionId || m.toSessionId === m.relayToSessionId) continue;
      if (nowMs - m.ts >= INTENT_MS) continue;
      const delivered = messages.some(
        (later) =>
          later.fromSessionId === m.toSessionId &&
          later.toSessionId === m.relayToSessionId &&
          later.ts >= m.ts
      );
      if (delivered) continue;
      const pair = `${m.toSessionId}|${m.relayToSessionId}`;
      if (!combined.has(pair)) {
        combined.set(pair, {
          key: `msg-relay-${m.id}`,
          fromId: m.toSessionId,
          toId: m.relayToSessionId,
          at: m.ts,
        });
      }
    }
    return [...combined.values()];
  }, [intents, messages, nowMs]);

  // Drag-to-relay cable + inline relay composer.
  const [cable, setCable] = useState<DragCable | null>(null);
  const [relayDraft, setRelayDraft] = useState<PendingRelayDraft | null>(null);
  const [relayBody, setRelayBody] = useState("");
  const [relaySending, setRelaySending] = useState(false);
  const [hoverId, setHoverId] = useState<string | null>(null);

  const canReceiveRelay = useCallback(
    (targetId: string, fromId: string) =>
      targetId !== fromId && !releasedIds.has(targetId),
    [releasedIds]
  );

  const startRelayCable = (fromId: string) => (event: ReactPointerEvent) => {
    if (event.button !== 0) return;
    event.stopPropagation();
    event.preventDefault();
    const pane = paneRef.current;
    if (!pane) return;
    const box = pane.getBoundingClientRect();
    const curView = viewRef.current;
    const exclude = new Set<string>([ROOT_ID, fromId, ...releasedIds]);

    const toCanvas = (e: { clientX: number; clientY: number }) =>
      screenToCanvas(e.clientX, e.clientY, box.left, box.top, curView);

    const target = event.currentTarget as HTMLElement;
    target.setPointerCapture(event.pointerId);

    let overId: string | null = null;
    let latestAt = toCanvas(event);
    let rafId = 0;
    setCable({ fromId, at: latestAt, overId: null });

    const onMove = (e: PointerEvent) => {
      latestAt = toCanvas(e);
      overId = hitTestNode(latestAt, rects, { excludeIds: exclude, slop: HIT_SLOP });
      if (!rafId) {
        rafId = requestAnimationFrame(() => {
          rafId = 0;
          setCable({ fromId, at: latestAt, overId });
        });
      }
    };

    const onUp = () => {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
      target.removeEventListener("pointermove", onMove);
      target.removeEventListener("pointerup", onUp);
      target.removeEventListener("pointercancel", onUp);
      setCable(null);
      if (overId) {
        setRelayDraft({ fromId, toId: overId });
        setRelayBody("");
      }
    };

    target.addEventListener("pointermove", onMove);
    target.addEventListener("pointerup", onUp);
    target.addEventListener("pointercancel", onUp);
  };

  // Clear any in-flight relay interaction if the team becomes bot-kept.
  useEffect(() => {
    if (!onSendRelay) {
      setCable(null);
      setRelayDraft(null);
    }
  }, [onSendRelay]);

  const submitRelayDraft = async () => {
    if (!onSendRelay || !relayDraft || !relayBody.trim() || relaySending) return;
    const { fromId, toId } = relayDraft;
    const text = relayBody.trim();
    setRelaySending(true);
    try {
      const ok = await onSendRelay(fromId, toId, text);
      if (ok) {
        const at = Date.now();
        setIntents((prev) => [
          ...prev,
          { key: `${fromId}|${toId}|${at}`, fromId, toId, at },
        ]);
        setRelayDraft(null);
        setRelayBody("");
      }
    } finally {
      setRelaySending(false);
    }
  };

  const connectRoleOf = (id: string): ConnectRole => {
    if (cable) {
      if (cable.fromId === id) return "source";
      if (cable.overId === id) return "target";
      return canReceiveRelay(id, cable.fromId) ? "eligible" : null;
    }
    if (relayDraft) {
      if (relayDraft.fromId === id) return "source";
      if (relayDraft.toId === id) return "target";
    }
    return null;
  };

  // Node dragging.
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const suppressClickRef = useRef(false);

  const startNodeDrag = (id: string) => (event: ReactPointerEvent) => {
    if (event.button !== 0) return;
    event.stopPropagation();
    const origin = rects[id];
    if (!origin) return;
    const target = event.currentTarget as HTMLElement;
    target.setPointerCapture(event.pointerId);
    const start = { x: event.clientX, y: event.clientY };
    const k = viewRef.current.k;
    let moved = false;
    let latestPos: Point | null = null;
    let rafId = 0;

    const onMove = (e: PointerEvent) => {
      const dx = (e.clientX - start.x) / k;
      const dy = (e.clientY - start.y) / k;
      if (!moved) {
        if (Math.hypot(dx, dy) < 3) return;
        moved = true;
        setDraggingId(id);
        setFollowing(false);
      }
      latestPos = { x: Math.round(origin.x + dx), y: Math.round(origin.y + dy) };
      if (!rafId) {
        rafId = requestAnimationFrame(() => {
          rafId = 0;
          if (latestPos) moveNode(id, latestPos);
        });
      }
    };

    const onUp = () => {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
      target.removeEventListener("pointermove", onMove);
      target.removeEventListener("pointerup", onUp);
      target.removeEventListener("pointercancel", onUp);
      if (!moved) return;
      if (latestPos) moveNode(id, latestPos);
      suppressClickRef.current = true;
      setDraggingId(null);
      commitPositions();
    };

    target.addEventListener("pointermove", onMove);
    target.addEventListener("pointerup", onUp);
    target.addEventListener("pointercancel", onUp);
  };

  // Letting go of a node that was dragged isn't a click on it.
  const onNodeClick = (pick: () => void) => () => {
    if (suppressClickRef.current) suppressClickRef.current = false;
    else pick();
  };
  const onNodeHover = (id: string) => (on: boolean) => setHoverId((cur) => (on ? id : cur === id ? null : cur));

  const onBackgroundPointerDown = useCallback((event: ReactPointerEvent) => {
    if (event.button !== 0) return;
    const start = { x: event.clientX, y: event.clientY };
    const origin = viewRef.current;
    const target = event.currentTarget as HTMLElement;
    target.setPointerCapture(event.pointerId);
    setPanning(true);
    let latestDx = 0;
    let latestDy = 0;
    let rafId = 0;

    const onMove = (e: PointerEvent) => {
      latestDx = e.clientX - start.x;
      latestDy = e.clientY - start.y;
      if (Math.abs(latestDx) + Math.abs(latestDy) > 2) setFollowing(false);
      if (!rafId) {
        rafId = requestAnimationFrame(() => {
          rafId = 0;
          setView({ ...origin, x: origin.x + latestDx, y: origin.y + latestDy });
        });
      }
    };

    const onUp = () => {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
        setView({ ...origin, x: origin.x + latestDx, y: origin.y + latestDy });
      }
      setPanning(false);
      target.removeEventListener("pointermove", onMove);
      target.removeEventListener("pointerup", onUp);
      target.removeEventListener("pointercancel", onUp);
    };

    target.addEventListener("pointermove", onMove);
    target.addEventListener("pointerup", onUp);
    target.addEventListener("pointercancel", onUp);
  }, []);

  const zoomBy = useCallback(
    (factor: number) => {
      setFollowing(false);
      setView((v) => zoomViewportAround(v, factor, paneSize.w / 2, paneSize.h / 2));
    },
    [paneSize.w, paneSize.h]
  );

  const markerBaseId = useId().replace(/:/g, "");
  const arrowId = `orchestrator-arrow-${markerBaseId}`;
  const arrowPrimaryId = `orchestrator-arrow-primary-${markerBaseId}`;

  const focusId = cable ? null : hoverId;
  const empty = layout.nodes.length === 0;
  const gridStep = 22 * view.k;
  const linkList = [...links.values()];
  const hasCustomPositions = Object.keys(positions).length > 0;

  return (
    <div
      ref={paneRef}
      onPointerDown={empty ? undefined : onBackgroundPointerDown}
      className={cn(
        "@container/team-graph relative h-full w-full touch-none select-none overflow-hidden bg-panel",
        !empty && (panning ? "cursor-grabbing" : "cursor-grab")
      )}
      style={{
        backgroundImage:
          "radial-gradient(circle, color-mix(in oklab, var(--color-border) 88%, transparent) 1px, transparent 1.3px)",
        backgroundSize: `${gridStep}px ${gridStep}px`,
        backgroundPosition: `${view.x}px ${view.y}px`,
      }}
    >
      {empty ? (
        <div className="flex h-full items-center justify-center">
          <span className="text-sm text-muted-foreground">
            No team members yet.
          </span>
        </div>
      ) : (
        <TooltipProvider delayDuration={380}>
          <div
            className="absolute left-0 top-0 origin-top-left will-change-transform"
            style={{
              transform: `translate(${view.x}px, ${view.y}px) scale(${view.k})`,
            }}
          >
            {/* Edges & drag-relay cable */}
            <svg
              width={1}
              height={1}
              overflow="visible"
              className="pointer-events-none absolute left-0 top-0"
              aria-hidden="true"
            >
              <defs>
                <marker
                  id={arrowId}
                  viewBox="0 0 8 8"
                  refX={7}
                  refY={4}
                  markerWidth={7}
                  markerHeight={7}
                  orient="auto-start-reverse"
                  markerUnits="userSpaceOnUse"
                >
                  <path
                    d="M0,0.5 L8,4 L0,7.5 z"
                    style={{ fill: "var(--color-muted-foreground)" }}
                  />
                </marker>
                <marker
                  id={arrowPrimaryId}
                  viewBox="0 0 8 8"
                  refX={7}
                  refY={4}
                  markerWidth={7}
                  markerHeight={7}
                  orient="auto-start-reverse"
                  markerUnits="userSpaceOnUse"
                >
                  <path d="M0,0.5 L8,4 L0,7.5 z" style={{ fill: "var(--color-primary)" }} />
                </marker>
              </defs>

              {linkList.map((link) => {
                const a = rects[link.a];
                const b = rects[link.b];
                if (!a || !b) return null;
                const curve = cubicBetween(a, b, link.bow);
                const touches = (id: string | null) =>
                  id !== null && (link.a === id || link.b === id);
                const highlighted = touches(selectedSessionId) || touches(focusId);
                const opacity =
                  (focusId !== null && !touches(focusId) ? 0.2 : 1) *
                  (releasedIds.has(link.a) || releasedIds.has(link.b) ? 0.45 : 1);
                const warmth = link.last
                  ? Math.max(0, 1 - (nowMs - link.last.ts) / WARM_MS)
                  : 0;
                const color = link.last
                  ? messageKindColor(link.last.kind)
                  : "var(--color-border)";
                const childWorking = link.reporting && working.has(link.b);

                return (
                  <g
                    key={link.key}
                    style={{ opacity, transition: "opacity 160ms ease-out" }}
                  >
                    {link.reporting ? (
                      <path
                        d={curve.d}
                        fill="none"
                        markerEnd={`url(#${arrowId})`}
                        style={{
                          stroke: highlighted
                            ? "color-mix(in oklab, var(--color-primary) 58%, var(--color-border))"
                            : "var(--color-border)",
                          strokeWidth: highlighted ? 1.85 : 1.35,
                        }}
                      />
                    ) : (
                      <path
                        d={curve.d}
                        fill="none"
                        strokeLinecap="round"
                        strokeDasharray="2 5"
                        markerEnd={link.ab > 0 ? `url(#${arrowId})` : undefined}
                        markerStart={link.ba > 0 ? `url(#${arrowId})` : undefined}
                        style={{
                          stroke: `color-mix(in oklab, ${color} ${highlighted ? 82 : 42 + warmth * 36}%, transparent)`,
                          strokeWidth: Math.min(3, 1.15 + link.count * 0.2),
                        }}
                      />
                    )}

                    {warmth > 0 ? (
                      <path
                        d={curve.d}
                        fill="none"
                        strokeLinecap="round"
                        strokeDasharray="3 9"
                        className={link.lastForward ? "orchestrator-edge-flow" : "orchestrator-edge-flow-rev"}
                        style={{
                          stroke: color,
                          strokeWidth: 1.7,
                          opacity: 0.28 + warmth * 0.6,
                        }}
                      />
                    ) : childWorking ? (
                      <path
                        d={curve.d}
                        fill="none"
                        strokeLinecap="round"
                        strokeDasharray="3 9"
                        className="orchestrator-edge-flow"
                        style={{
                          stroke: `color-mix(in oklab, ${STATUS_COLOR.working} 78%, transparent)`,
                          strokeWidth: 1.65,
                        }}
                      />
                    ) : null}
                  </g>
                );
              })}

              {/* Pending relay edge while inline composer is open */}
              {relayDraft && rects[relayDraft.fromId] && rects[relayDraft.toId] ? (
                <path
                  d={cubicBetween(rects[relayDraft.fromId], rects[relayDraft.toId], CHATTER_BOW).d}
                  fill="none"
                  strokeLinecap="round"
                  strokeDasharray="5 6"
                  markerEnd={`url(#${arrowPrimaryId})`}
                  className="orchestrator-edge-pending"
                  style={{ stroke: "var(--color-primary)", strokeWidth: 1.9 }}
                />
              ) : null}

              {/* Sent relays waiting for member handoff */}
              {activePendingRelays.map((intent) => {
                const a = rects[intent.fromId];
                const b = rects[intent.toId];
                if (!a || !b) return null;
                return (
                  <path
                    key={intent.key}
                    d={cubicBetween(a, b, CHATTER_BOW).d}
                    fill="none"
                    strokeLinecap="round"
                    strokeDasharray="5 6"
                    markerEnd={`url(#${arrowPrimaryId})`}
                    className="orchestrator-edge-pending"
                    style={{ stroke: "var(--color-primary)", strokeWidth: 1.6 }}
                  />
                );
              })}

              {cable ? <RelayCable cable={cable} rects={rects} /> : null}
            </svg>

            {/* Midpoint traffic counts */}
            {linkList.map((link) => {
              const a = rects[link.a];
              const b = rects[link.b];
              if (!a || !b || link.count === 0) return null;
              const mid = midpointOf(cubicBetween(a, b, link.bow));
              return (
                <span
                  key={`count-${link.key}`}
                  className="pointer-events-none absolute flex -translate-x-1/2 -translate-y-1/2 items-center gap-0.5 rounded-full border border-border bg-card px-1.5 py-[2px] font-mono text-tiny leading-none text-muted-foreground shadow-xs"
                  style={{ left: mid.x, top: mid.y }}
                >
                  <MessageSquare className="size-2.5" />
                  {link.count}
                </span>
              );
            })}

            {/* Live animated sparks */}
            <SparkLayer
              sparks={sparks}
              rects={rects}
              onArrive={handleSparkArrive}
            />

            {rects[ROOT_ID] ? (
              <TeamRootNode
                title={title}
                status={status}
                accent={accent}
                selected={briefOpen}
                x={rects[ROOT_ID].x}
                y={rects[ROOT_ID].y}
                dragging={draggingId === ROOT_ID}
                ping={pings[ROOT_ID]}
                onPointerDown={startNodeDrag(ROOT_ID)}
                onClick={onNodeClick(onOpenBrief)}
                onHover={onNodeHover(ROOT_ID)}
              />
            ) : null}

            {/* Member nodes */}
            {layout.nodes.map((node) => {
              const member = memberById.get(node.sessionId);
              const at = rects[node.sessionId];
              if (!member || !at) return null;
              const isLead = node.tier === "lead";
              return (
                <TeamNode
                  key={member.sessionId}
                  member={member}
                  team={team}
                  displayName={displayNameOf(member, roles)}
                  roleLabel={roleLabelOf(member, roles)}
                  roleIcon={roleIconOf(member, roles)}
                  roleDescription={roleDescriptionOf(member, roles)}
                  adapterName={
                    member.adapterId ? adapterLabel(clis, member.adapterId) : undefined
                  }
                  accent={accent}
                  isLead={isLead}
                  selected={member.sessionId === selectedSessionId}
                  x={at.x}
                  y={at.y}
                  dragging={draggingId === member.sessionId}
                  connect={connectRoleOf(member.sessionId)}
                  ping={pings[member.sessionId]}
                  stats={
                    stats[member.sessionId] ?? { sent: 0, received: 0, last: null }
                  }
                  hoverSuppressed={
                    draggingId !== null || panning || cable !== null
                  }
                  labelOf={labelOf}
                  onPointerDown={startNodeDrag(member.sessionId)}
                  onClick={onNodeClick(() => onSelectSession(member.sessionId))}
                  onJumpToSession={() => onJumpToSession(member.sessionId)}
                  onPortPointerDown={
                    !onSendRelay || releasedIds.has(member.sessionId)
                      ? undefined
                      : startRelayCable(member.sessionId)
                  }
                  onHover={onNodeHover(member.sessionId)}
                />
              );
            })}
          </div>
        </TooltipProvider>
      )}

      {/* Inline relay composer opened when dropping a relay handle onto a target node */}
      {relayDraft ? (
        <form
          onPointerDown={(e) => e.stopPropagation()}
          onSubmit={(e) => {
            e.preventDefault();
            void submitRelayDraft();
          }}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              e.stopPropagation();
              setRelayDraft(null);
            }
          }}
          className="absolute bottom-12 left-1/2 z-30 flex w-[min(28rem,calc(100%-2rem))] -translate-x-1/2 flex-col gap-2 rounded-xl border border-primary/45 bg-popover/95 p-3 shadow-xl backdrop-blur-md"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-1.5 text-xs font-medium text-foreground">
              <span className="truncate font-semibold">{labelOf(relayDraft.fromId)}</span>
              <ArrowRight className="size-3 shrink-0 text-primary" />
              <span className="truncate font-semibold">{labelOf(relayDraft.toId)}</span>
              <span className="shrink-0 font-mono text-micro uppercase tracking-[0.06em] text-muted-foreground">
                Relay
              </span>
            </div>
            <button
              type="button"
              aria-label="Cancel relay"
              onClick={() => setRelayDraft(null)}
              className="rounded p-0.5 text-muted-foreground hover:bg-hover hover:text-foreground"
            >
              <X className="size-3.5" />
            </button>
          </div>

          <div className="flex items-center gap-2">
            <Input
              autoFocus
              controlSize="sm"
              value={relayBody}
              disabled={relaySending}
              onChange={(e) => setRelayBody(e.target.value)}
              placeholder={`Ask ${labelOf(relayDraft.fromId)} to relay to ${labelOf(relayDraft.toId)}…`}
            />
            <Button
              type="submit"
              size="sm"
              disabled={!relayBody.trim() || relaySending}
              className="shrink-0 gap-1"
            >
              <Send className="size-3" />
              {relaySending ? "Sending…" : "Send"}
            </Button>
          </div>
        </form>
      ) : null}

      {/* Legend + zoom/tidy/fit toolbar in one bottom bar so narrow panes never overlap */}
      {!empty ? (
        <div className="pointer-events-none absolute inset-x-2.5 bottom-2.5 flex items-center justify-between gap-2">
          <div
            onPointerDown={(e) => e.stopPropagation()}
            className="hidden shrink-0 items-center gap-3 rounded-md border border-border/60 bg-panel/95 px-2.5 py-1 text-micro text-muted-foreground shadow-xs @min-[420px]/team-graph:flex"
          >
            <span className="flex items-center gap-1 whitespace-nowrap">
              <span
                className="size-1.5 rounded-full"
                style={{ background: messageKindColor("message") }}
              />
              Message
            </span>
            <span className="flex items-center gap-1 whitespace-nowrap">
              <span
                className="size-1.5 rounded-full"
                style={{ background: messageKindColor("report") }}
              />
              Report
            </span>
            <span className="flex items-center gap-1 whitespace-nowrap">
              <span
                className="size-1.5 rounded-full"
                style={{ background: messageKindColor("relay") }}
              />
              Relay
            </span>
            {onSendRelay ? (
              <span className="hidden whitespace-nowrap opacity-75 @min-[560px]/team-graph:inline">
                · Drag handle to relay
              </span>
            ) : null}
          </div>

          <div
            onPointerDown={(e) => e.stopPropagation()}
            className="pointer-events-auto ml-auto flex shrink-0 items-center gap-px rounded-md border border-border/60 bg-panel/95 p-0.5 shadow-xs"
          >
            <TooltipProvider delayDuration={250}>
              <CanvasToolButton
                label="Tidy layout"
                disabled={!hasCustomPositions}
                onClick={() => {
                  resetPositions();
                  setFollowing(true);
                }}
              >
                <LayoutGrid className="size-3.5" />
              </CanvasToolButton>
              <CanvasToolButton
                label="Fit to view"
                active={following}
                onClick={() => {
                  setFollowing(true);
                  fitNow();
                }}
              >
                <Scan className="size-3.5" />
              </CanvasToolButton>
              <span className="mx-0.5 h-3.5 w-px bg-border" />
              <CanvasToolButton label="Zoom out" onClick={() => zoomBy(1 / 1.2)}>
                <Minus className="size-3.5" />
              </CanvasToolButton>
              <span className="w-9 text-center font-mono text-micro tabular-nums text-muted-foreground">
                {Math.round(view.k * 100)}%
              </span>
              <CanvasToolButton label="Zoom in" onClick={() => zoomBy(1.2)}>
                <Plus className="size-3.5" />
              </CanvasToolButton>
            </TooltipProvider>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function RelayCable({
  cable,
  rects,
}: {
  cable: DragCable;
  rects: Record<string, Point>;
}) {
  const from = rects[cable.fromId];
  if (!from) return null;
  const over = cable.overId ? rects[cable.overId] : undefined;

  let d: string;
  let tip: Point;
  if (over) {
    const cubic = cubicBetween(from, over, CHATTER_BOW);
    d = cubic.d;
    tip = cubic.p3;
  } else {
    const start = { x: from.x + NODE_W, y: from.y + NODE_H / 2 };
    const reach = Math.max(32, Math.hypot(cable.at.x - start.x, cable.at.y - start.y) / 2);
    const c1 = { x: start.x + reach, y: start.y };
    d = `M${start.x},${start.y} C${c1.x},${c1.y} ${cable.at.x},${cable.at.y} ${cable.at.x},${cable.at.y}`;
    tip = cable.at;
  }

  return (
    <g>
      <path
        d={d}
        fill="none"
        strokeLinecap="round"
        style={{ stroke: "var(--color-primary)", strokeWidth: 5, opacity: 0.18 }}
      />
      <path
        d={d}
        fill="none"
        strokeLinecap="round"
        strokeDasharray="4 6"
        className="orchestrator-edge-flow"
        style={{ stroke: "var(--color-primary)", strokeWidth: 1.8 }}
      />
      <circle
        cx={tip.x}
        cy={tip.y}
        r={over ? 5 : 4}
        style={{ fill: "var(--color-primary)" }}
      />
    </g>
  );
}

function CanvasToolButton({
  label,
  onClick,
  disabled,
  active,
  children,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  active?: boolean;
  children: React.ReactNode;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          aria-label={label}
          onClick={onClick}
          disabled={disabled}
          className={cn(
            "inline-flex size-6 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-hover hover:text-foreground disabled:pointer-events-none disabled:opacity-35",
            active && "text-primary"
          )}
        >
          {children}
        </button>
      </TooltipTrigger>
      <TooltipContent side="top">{label}</TooltipContent>
    </Tooltip>
  );
}

export default TeamGraph;
