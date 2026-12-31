import { createContext, useContext, useEffect, useRef } from "react";
import type { InspectorSectionId } from "./types";

type Refresh = () => unknown;

export type Inspector = {
  collapsed: Partial<Record<InspectorSectionId, boolean>>;
  toggle: (id: InspectorSectionId) => void;
  /** A grip was taken; the sections make way while it is held. */
  dragging: boolean;
  onGrip: () => void;
  onDropped: () => void;
  onNudge: (id: InspectorSectionId, by: -1 | 1) => void;
  /** Adds to what the panel's refresh button reads again; returns how to leave. */
  onRefresh: (fn: Refresh) => () => void;
};

export const InspectorContext = createContext<Inspector | null>(null);

export function useInspector(): Inspector {
  const inspector = useContext(InspectorContext);
  if (!inspector) throw new Error("A section needs the panel around it");
  return inspector;
}

/** What to read again when the user asks. The button turns until all of it is in. */
export function useRefresh(fn: Refresh): void {
  const { onRefresh } = useInspector();
  const latest = useRef(fn);
  latest.current = fn;
  useEffect(() => onRefresh(() => latest.current()), [onRefresh]);
}
