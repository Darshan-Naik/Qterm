import { useEffect, useRef } from "react";

/**
 * qortex-query-react memoizes `useQuery` on the serialized key alone and does
 * not re-subscribe when `enabled` flips from false to true. Trigger a refetch
 * on that transition so deferred dropdown/panel queries always load on open.
 */
export function useEnabledRefetch(
  enabled: boolean,
  refetch: () => Promise<unknown>,
  key?: string
) {
  const prevEnabled = useRef(enabled);
  const prevKey = useRef(key);
  useEffect(() => {
    const becameEnabled = enabled && !prevEnabled.current;
    const keyChangedWhileEnabled = enabled && prevKey.current !== key;
    prevEnabled.current = enabled;
    prevKey.current = key;
    if (becameEnabled || keyChangedWhileEnabled) void refetch();
  }, [enabled, key, refetch]);
}
