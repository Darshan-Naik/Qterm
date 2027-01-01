import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { readDeviceList, readDeviceRecord, writeDeviceJSON } from "@/lib/deviceStore";
import type { Inspector } from "./inspectorContext";
import { nudged, orderFrom, withShown } from "./sectionOrder";
import type { InspectorSectionId } from "./types";

const COLLAPSE_KEY = "qterm.sessionInspector.collapsed";
const ORDER_KEY = "qterm.sessionInspector.order";

/** Sections go on gliding to their place for a moment after the drop. */
const SETTLE_MS = 400;

/** Which sections are folded and what order they are in, remembered on this Mac. */
export function useSectionLayout(shows: (id: InspectorSectionId) => boolean) {
  const [collapsed, setCollapsed] = useState<Inspector["collapsed"]>(() => readDeviceRecord<boolean>(COLLAPSE_KEY));
  const [order, setOrder] = useState(() => orderFrom(readDeviceList(ORDER_KEY)));
  const [dragging, setDragging] = useState(false);
  const settling = useRef(0);
  const orderRef = useRef(order);
  orderRef.current = order;
  useEffect(() => () => window.clearTimeout(settling.current), []);

  const toggle = useCallback((id: InspectorSectionId) => {
    setCollapsed((prev) => {
      const next = { ...prev, [id]: !prev[id] };
      writeDeviceJSON(COLLAPSE_KEY, next);
      return next;
    });
  }, []);

  const onGrip = useCallback(() => {
    window.clearTimeout(settling.current);
    setDragging(true);
  }, []);

  const onDropped = useCallback(() => {
    writeDeviceJSON(ORDER_KEY, orderRef.current);
    window.clearTimeout(settling.current);
    settling.current = window.setTimeout(() => setDragging(false), SETTLE_MS);
  }, []);

  const shown = order.filter(shows);
  const setShown = (next: InspectorSectionId[]) => {
    orderRef.current = withShown(orderRef.current, next);
    setOrder(orderRef.current);
  };
  const shownRef = useRef({ shown, setShown });
  shownRef.current = { shown, setShown };

  const onNudge = useCallback(
    (id: InspectorSectionId, by: -1 | 1) => {
      onGrip();
      // Measured where they are first, then moved.
      window.requestAnimationFrame(() => {
        const now = shownRef.current;
        now.setShown(nudged(now.shown, id, by));
        onDropped();
      });
    },
    [onGrip, onDropped]
  );

  const layout = useMemo(
    () => ({ collapsed, toggle, dragging, onGrip, onDropped, onNudge }),
    [collapsed, toggle, dragging, onGrip, onDropped, onNudge]
  );
  return { shown, setShown, layout };
}
