import { useEffect, useState } from "react";
import { ChatDiscoverModels } from "../../../wailsjs/go/main/App";

/**
 * Asks an agent what it offers when it hasn't said yet, so a model can be picked
 * before its first chat. True while the answer is awaited; the list itself comes
 * through useAgentModels.
 */
export function useModelLook(adapterId: string, wanted: boolean): boolean {
  const [looking, setLooking] = useState<string | null>(null);
  useEffect(() => {
    if (!adapterId || !wanted) return;
    let alive = true;
    setLooking(adapterId);
    void ChatDiscoverModels(adapterId)
      .catch(() => undefined)
      .finally(() => alive && setLooking(null));
    return () => {
      alive = false;
    };
  }, [adapterId, wanted]);
  return looking === adapterId;
}
